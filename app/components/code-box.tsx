import { Form, Link } from "react-router";
import { ghs } from "~/money";

export function CodeBox({ shop, cart }: { shop: string; cart: { n: number; itemsMinor: number } | null }) {
  return (
    <div className="code">
      {cart && (
        <div className="bagline">
          <Link to={`/s/${shop}/cart`}><b>{cart.n} in your cart</b> {ghs(cart.itemsMinor)}</Link>
          <Link className="out" to={`/s/${shop}/checkout`}>Checkout</Link>
        </div>
      )}
      <Form action={`/s/${shop}/find`} role="search">
        <label htmlFor="code" className={cart ? "small" : undefined}>Heard a code on the live?</label>
        <div>
          <input id="code" name="c" required placeholder="For example, D07" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={12} enterKeyHint="go" />
          <button>Find it</button>
        </div>
      </Form>
    </div>
  );
}
