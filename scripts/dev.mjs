import { spawn } from "node:child_process";

const procs = [];

function launch(cmd, args) {
  const child = spawn(cmd, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  child.on("exit", (code) => {
    shutdown(code ?? 0);
  });
  procs.push(child);
}

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of procs) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

launch("node", ["--no-warnings", "server/index.mjs"]);
launch("npx", ["vite"]);
