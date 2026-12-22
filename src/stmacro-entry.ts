// The page's copy of the engine (scripts/build-stmacro.ts).
import { evaluate } from "./stmacro";
(globalThis as any).STMacro = { evaluate };
