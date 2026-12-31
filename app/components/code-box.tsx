import { Form } from "react-router";

export function CodeBox({ shop }: { shop: string }) {
  return (
    <Form className="code" action={`/s/${shop}/find`} role="search">
      <label htmlFor="code">Heard a code on the live?</label>
      <div>
        <input id="code" name="c" required placeholder="For example, D07" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={12} enterKeyHint="go" />
        <button>Find it</button>
      </div>
    </Form>
  );
}
