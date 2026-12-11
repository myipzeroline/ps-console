import { admin } from "./admin";
import { common } from "./common";
import { staffConsole } from "./console";
import { errors } from "./errors";
import { ledger } from "./ledger";
import { meta } from "./meta";
import { site } from "./site";

/** Thai is the source language: every other language is checked against this shape. */
const th = { common, ledger, site, errors, admin, meta, console: staffConsole };
export default th;
