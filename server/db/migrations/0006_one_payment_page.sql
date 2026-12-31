-- Set by whichever tap opens the payment page. Other taps wait for its address instead of opening a second page.
alter table payments add column started_at timestamptz;
grant update (started_at) on payments to app_tenant;
