// Real helper + disposable Git worktree. Both terminal and panel APIs are fixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync, symlinkSync, realpathSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("only the pinned Boss can return one verdict for the original Space and revision", async t => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "return-")));
  t.after(() => rmSync(home, {recursive:true,force:true}));
  const app = join(home, "app"), root = join(home, "a repo");
  mkdirSync(app); mkdirSync(root);
  const env = { ...process.env, HOME:home, HERDR_APP_HOME:app, PATH:home + ":" + process.env.PATH, HC_TERMINAL_ID:"t2" };
  const opts = { env, cwd:root, encoding:"utf8" };
  const helper = fileURLToPath(new URL("../mods/office-agents/office-boss.py",import.meta.url));
  const invoke = (args, input) => spawnSync("python3", ["-I",helper,...args], {...opts,input});
  const git = (...args) => assert.equal(spawnSync("git",args,opts).status,0);
  git("init","-q","-b","main");
  writeFileSync(join(home,"hc"), '#!/bin/sh\nif [ "$1" = get ]; then cat "$HOME/$2"; else echo \'{"terminals":[{"address":"t2"}]}\'; fi\n',{mode:0o755});
  writeFileSync(join(home,"herdr-app"), '#!/bin/sh\necho "$*" > "$HOME/call"; echo \'{"ok":true}\'\n',{mode:0o755});
  const save = (n, overrides={}) => writeFileSync(join(home,"t"+n),JSON.stringify({
    address:"t"+n,pid:n,created_ms:123,state:"live",status:{state:"working",app:"codex"},cwd:root,
    labels:n===1?{"herdr.space":"s"}:{"office.space":"s","office.role":"boss"},...overrides,
  }));
  save(1); save(2);
  const send = run => invoke(["send-review"],JSON.stringify({
    run,root,ids:["f-1"],task:"PRIVATE_REQUEST",revision:["main","(initial)"],
    target:{space:"s",caller:["t1",123,1,"codex"],boss:["t2",123,2,"codex"]},
  }));
  const claim = () => invoke(["claim",readFileSync(join(home,"call"),"utf8").trim().split(":").at(-1)]);
  const run = "b-return", target = [run,"s",root,"(initial)"];
  const route = join(app,"data","office-agents","review-results",run);
  const report = ["report-review",run];
  const verdict = {id:"f-1",verdict:"fixed",evidence:"Đã kiểm tra"};
  const data = JSON.stringify({version:1,run,verdicts:[verdict]});
  const read = (...args) => invoke(["read-review",...args]);
  assert.notEqual(send("b-../escape").status,0);
  assert.equal(send(run).status,0);
  assert.equal(statSync(route).mode & 0o777,0o600);
  assert.ok(!readFileSync(route,"utf8").includes("PRIVATE_REQUEST"));
  assert.notEqual(invoke(report,data).status,0);
  assert.equal(claim().status,0);
  assert.equal(read(...target).stdout,"");
  assert.notEqual(send(run).status,0);
  for (const bad of [data.replace("f-1","f-2"), data.replace(run,"b-other"), data+" ".repeat(65536), "{}", "{"])
    assert.notEqual(invoke(report,bad).status,0);
  for (const override of [{pid:99},{cwd:home},{labels:{"office.role":"boss","office.space":"elsewhere"}}]) {
    save(2,override);
    assert.notEqual(invoke(report,data).status,0);
  }
  save(2);
  git("symbolic-ref","HEAD","refs/heads/other");
  assert.notEqual(invoke(report,data).status,0);
  git("symbolic-ref","HEAD","refs/heads/main");
  const submissions = [1,2].map(async () => {
    const child = spawn("python3",["-I",helper,...report],opts);
    child.stdin.end(data);
    return (await once(child,"exit"))[0];
  });
  assert.deepEqual((await Promise.all(submissions)).sort(),[0,1]);
  for (const bad of [[run,"other",root,"(initial)"],[run,"s",home,"(initial)"],[run,"s",root,"other"]]) {
    assert.notEqual(read(...bad).status,0);
    assert.notEqual(invoke(["drop-review",...bad]).status,0);
  }
  assert.deepEqual(JSON.parse(read(...target).stdout),JSON.parse(data));
  assert.equal(invoke(["drop-review",...target]).status,0);
  assert.equal(read(...target).stdout,"");
  assert.notEqual(invoke(report,data).status,0);
  assert.equal(send(run).status,0);
  utimesSync(route,1,1);
  assert.equal(read(...target).stdout,"");
  assert.notEqual(claim().status,0);
  symlinkSync(join(home,"t2"),route);
  assert.notEqual(read(...target).status,0);
});
