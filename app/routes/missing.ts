import { data } from "react-router";

/** Any address we don't have. Answering it here keeps bots' guesses out of the error log. */
export const loader = () => { throw data("page", { status: 404 }); };
export default () => null;
