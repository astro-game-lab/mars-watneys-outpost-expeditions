// The balance contract for chapter 3 and the sandbox (tests/balance-run.mjs):
// every mission winnable at every difficulty, its warned-against strategy
// losing. Kept apart from tests/balance.test.mjs so a local run can pick one.

import { balanceTests } from "./balance-run.mjs";

balanceTests((m) => (m.chapter || 1) >= 3);
