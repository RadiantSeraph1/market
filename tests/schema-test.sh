#!/usr/bin/env bash
# Loads the first migration into a temporary PostgreSQL 16 and exercises the stock, payment and isolation rules.
set -u
B=/usr/lib/postgresql/16/bin; H=$(cd "$(dirname "$0")" && pwd); D=$(mktemp -d /var/tmp/pgtest.XXXXXX); W=$D
chown postgres $D
su postgres -c "$B/initdb -D $D/d -A trust >/dev/null && $B/pg_ctl -D $D/d -o '-p 5499 -k $D -c listen_addresses= -c max_connections=200' -l $D/log -w start" | tail -1
q(){ psql -h $D -p 5499 -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
q -f $H/../server/db/migrations/0001_initial.sql && echo "schema loads"
cat > $W/fix.sql <<'S'
create function mkshop(s text) returns uuid language sql as $$ insert into shops(slug,name,city,area,status) values(s,s,'Accra','Osu','active') returning id $$;
create function mkvar(s uuid, n int) returns uuid language plpgsql as $$ declare p uuid; v uuid; begin
 insert into products(shop_id,title,price_minor,status) values(s,'Dress',10000,'published') returning id into p;
 insert into variants(shop_id,product_id,option1) values(s,p,'M') returning id into v; perform adjust_stock(v,n,'initial',null,null); return v; end $$;
create function buy(s uuid, vs uuid[], n int) returns text language plpgsql as $$ declare o uuid; r text; begin
 insert into orders(shop_id,number,checkout_key,access_token_hash,buyer_name,buyer_phone_e164,method,contact_share_consent,items_minor,total_minor)
 values(s,gen_random_uuid()::text,gen_random_uuid(),sha256(gen_random_uuid()::text::bytea),'B','+233200000000','arrange_later',true,10000*n*cardinality(vs),10000*n*cardinality(vs)) returning id into o;
 insert into order_items(shop_id,order_id,variant_id,title,unit_price_minor,qty) select s,o,x,'Dress',10000,n from unnest(vs) x;
 perform reserve_order(o,'15 min'); r:=o::text;
 insert into payments(shop_id,order_id,provider,environment,reference,provider_account_ref,amount_minor) values(s,o,'paystack','test',r,'ACCT',10000*n*cardinality(vs)); return r; end $$;
create function pay(ref text) returns text language sql as $$ select apply_payment(ref,'t'||ref,'ACCT','test',(select amount_minor from payments where reference=ref),'GHS',195) $$;
create function st(v uuid) returns text language sql as $$ select (on_hand-reserved)||' avail / '||reserved||' reserved' from variants where id=v $$;
S
q -f $W/fix.sql; q -c 'create role tl login in role app_tenant'
S=$(q -c "select mkshop('shop-a')"); S2=$(q -c "select mkshop('shop-b')")
echo "--1 concept-doc 100 dresses"
V=$(q -c "select mkvar('$S',100)"); A=$(q -c "select buy('$S','{$V}',2)"); q -c "select st('$V')"
BB=$(q -c "select buy('$S','{$V}',3)"); q -c "select pay('$BB')" -c "select st('$V')" -c "select pay('$A')" -c "select st('$V')"
C=$(q -c "select buy('$S','{$V}',1)"); q -c "select release_order('$C','expired')" -c "select st('$V')"
echo "--2 100 parallel buyers, 1 left"
V1=$(q -c "select mkvar('$S',1)"); for i in $(seq 100); do q -c "select buy('$S','{$V1}',1)" >$D/r$i 2>&1 & done; wait
echo "reserved orders: $(q -c "select count(*) from order_items i join orders o on o.id=i.order_id where variant_id='$V1' and stock='reserved'"); OUT_OF_STOCK: $(cat $D/r[0-9]* | grep -c 'ERROR:  OUT_OF_STOCK')"; q -c "select st('$V1')"
echo "--3 same webhook 30x in parallel"
W1=$(q -c "select order_id from inventory_ledger where variant_id='$V1' and reason='reserve'"); for i in $(seq 30); do q -c "select pay('$W1')" & done | sort | uniq -c; wait; q -c "select st('$V1')" -c "select count(*)||' sale ledger rows, '||(select count(*) from financial_entries where order_id='$W1' and kind='goods')||' goods entries' from inventory_ledger where order_id='$W1' and reason='sale'"
echo "--4 late payment: stock left / stock gone / cancelled / second attempt"
V2=$(q -c "select mkvar('$S',1)"); L=$(q -c "select buy('$S','{$V2}',1)"); q -c "select release_order('$L','expired')" -c "select pay('$L')" -c "select st('$V2')"
V3=$(q -c "select mkvar('$S',1)"); L=$(q -c "select buy('$S','{$V3}',1)"); q -c "select release_order('$L','expired')"; M=$(q -c "select buy('$S','{$V3}',1)"); q -c "select pay('$M')" -c "select pay('$L')" -c "select st('$V3')" -c "select status,payment_status,stock from orders where id='$L'"
V4=$(q -c "select mkvar('$S',5)"); L=$(q -c "select buy('$S','{$V4}',1)"); q -c "select release_order('$L','cancelled')" -c "select pay('$L')" -c "select st('$V4')"
L=$(q -c "select buy('$S','{$V4}',1)"); q -c "insert into payments(shop_id,order_id,provider,environment,reference,provider_account_ref,amount_minor) values('$S','$L','paystack','test','2nd-$L','ACCT',10000)" -c "select pay('$L')" -c "select pay('2nd-$L')" -c "select st('$V4')"
echo "--5 payment racing expiry, 200 orders"
V5=$(q -c "select mkvar('$S',200)"); q -c "select buy('$S','{$V5}',1) from generate_series(1,200)" > $D/o; (while read o; do echo "select pay('$o');"; done <$D/o | q) >$D/p & (tac $D/o | while read o; do echo "select release_order('$o','expired');"; done | q) > $D/x; wait; sort $D/p | uniq -c; q -c "select st('$V5')"
echo "--6 deadlock + chaos: 40 clients, 3 variants, random order"
X=$(q -c "select mkvar('$S',300)"); Y=$(q -c "select mkvar('$S',300)"); Z=$(q -c "select mkvar('$S',300)")
cat > $D/c.sql <<S
\set r random(1,6)
\set k random(1,3)
do \$\$ declare o text; vs uuid[]; begin
 vs := case :r when 1 then '{$X,$Y,$Z}' when 2 then '{$Z,$Y,$X}' when 3 then '{$Y,$X}' when 4 then '{$X,$Z}' when 5 then '{$Z,$X}' else '{$Y}' end;
 begin o := buy('$S', vs, 1); exception when sqlstate 'P0001' then return; end;
 if :k = 1 then perform pay(o); elsif :k = 2 then perform release_order(o::uuid,'expired'); end if; end \$\$;
S
su postgres -c "$B/pgbench -h $D -p 5499 -n -c 40 -j 4 -t 50 -f $D/c.sql postgres" 2>&1 | grep -E 'processed|failed|deadlock|error|tps'
echo "deadlocks: $(q -c "select deadlocks from pg_stat_database where datname='postgres'")"
echo "variants whose ledger disagrees: $(q -c "select count(*) from variants v where row(on_hand,reserved) is distinct from (select row(sum(delta_on_hand)::int,sum(delta_reserved)::int) from inventory_ledger where variant_id=v.id)")"
echo "--7 refused operations"
t(){ q -c "$2" >/dev/null 2>$D/e && echo "NOT REFUSED: $1" || echo "refused: $1 ($(grep -m1 ERROR $D/e | cut -c9-80))"; }
t "edit paid total" "update orders set total_minor=1,items_minor=1 where id='$W1'"
t "delete ledger row" "delete from inventory_ledger"
t "fee on arrange-later order" "insert into orders(shop_id,number,checkout_key,access_token_hash,buyer_name,buyer_phone_e164,method,contact_share_consent,items_minor,delivery_minor,total_minor) values('$S','z',gen_random_uuid(),'x','B','+233200000000','arrange_later',true,100,20,120)"
P=$(q -c "select id from payments where reference='$W1'"); q -c "insert into refunds(shop_id,payment_id,amount_minor,reason,request_key) values('$S','$P',6000,'x',gen_random_uuid())"
t "refund over paid amount" "insert into refunds(shop_id,payment_id,amount_minor,reason,request_key) values('$S','$P',6000,'x',gen_random_uuid())"
q -c "insert into users(id,name,email) values('00000000-0000-0000-0000-000000000001','o','o@x'),('00000000-0000-0000-0000-000000000002','p','p@x')" -c "insert into platform_staff(user_id,role) values('00000000-0000-0000-0000-000000000001','owner')"
t "second owner" "insert into platform_staff(user_id,role) values('00000000-0000-0000-0000-000000000002','owner')"
t "demote owner" "update platform_staff set role='reporting'"
t "invite an owner" "insert into staff_invites(email,roles,token_hash,invited_by,expires_at) values('a@x','{owner}','x','00000000-0000-0000-0000-000000000001',now())"
echo "wrong amount -> $(L=$(q -c "select buy('$S','{$V4}',1)"); q -c "select apply_payment('$L','bad','ACCT','test',1,'GHS',0)" -c "select payment_status from orders where id='$L'" | xargs)"
echo "--8 isolation (role app_tenant)"
q -c "select mkvar('$S2',7)" >/dev/null
r(){ q -c "begin; set local role app_tenant; $1" 2>&1 | tail -1 | cut -c1-90; }
echo "no shop set: $(r "select count(*) from orders;") orders"
echo "shop B sees: $(r "set local app.shop_id='$S2'; select (select count(*) from orders)||' orders, '||(select count(*) from variants)||' variants, '||(select count(*) from shops)||' shops';")"
echo "shop B updates A's variant: $(r "set local app.shop_id='$S2'; with u as (update variants set low_stock_at=9 where id='$V' returning 1) select count(*) from u;") rows"
echo "shop B inserts into A: $(r "set local app.shop_id='$S2'; insert into products(shop_id,title,price_minor) values('$S','x',1);")"
echo "seller un-suspends self: $(r "set local app.shop_id='$S2'; update shops set status='active';")"
echo "seller edits payout: $(r "set local app.shop_id='$S2'; update payment_accounts set provider_ref='x';")"
echo "seller marks order paid: $(r "set local app.shop_id='$S'; update orders set payment_status='paid';")"
echo "seller sets stock directly: $(r "set local app.shop_id='$S'; update variants set on_hand=99;")"
echo "seller calls apply_payment: $(r "set local app.shop_id='$S'; select apply_payment('a','a','a','test',1,'GHS',0);")"
echo "seller approves own refund: $(r "set local app.shop_id='$S'; update refunds set status='approved';")"
echo "B adjusts A's stock via function: $(r "set local app.shop_id='$S2'; select adjust_stock('$V',1,'restock',null,null);")"
echo "A adjusts own stock: $(r "set local app.shop_id='$S'; select adjust_stock('$V',5,'restock',null,null);")"
echo "tenant with no shop set calls function: $(psql -h $D -p 5499 -U tl -d postgres -qAt -c "select adjust_stock('$V',1,'restock',null,null)" 2>&1 | head -1)"
q -c "create function chk() returns text language plpgsql as \$\$ declare o uuid := gen_random_uuid(); begin insert into orders(id,shop_id,number,checkout_key,access_token_hash,buyer_name,buyer_phone_e164,method,contact_share_consent,items_minor,total_minor) values(o,'$S','tt',gen_random_uuid(),'tt','B','+233200000000','arrange_later',true,10000,10000); insert into order_items(shop_id,order_id,variant_id,title,unit_price_minor,qty) values('$S',o,'$V','D',10000,1); perform reserve_order(o,'15 min'); insert into payments(shop_id,order_id,provider,environment,reference,provider_account_ref,amount_minor) values('$S',o,'paystack','test','tt','ACCT',10000); return 'ok'; end \$\$"
echo "full checkout as tenant role: $(r "set local app.shop_id='$S'; select chk();")"
echo "seller reads audit log: $(r "set local app.shop_id='$S2'; select count(*) from audit_log;")"
su postgres -c "$B/pg_ctl -D $D/d -m fast stop" | tail -1

rm -rf "$D"
