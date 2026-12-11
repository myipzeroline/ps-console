import type th from "../th";
import { admin } from "./admin";
import { common } from "./common";
import { staffConsole } from "./console";
import { errors } from "./errors";
import { ledger } from "./ledger";
import { meta } from "./meta";
import { site } from "./site";

const dict: typeof th = { common, ledger, site, errors, admin, meta, console: staffConsole };
export default dict;
