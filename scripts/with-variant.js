const { spawn } = require("child_process");

const variant = (process.argv[2] || "").trim().toLowerCase();
const command = process.argv[3];
const args = process.argv.slice(4);

if ((variant !== "resident" && variant !== "staff") || !command) {
  console.error(
    "Usage: node scripts/with-variant.js <resident|staff> <command> [...args]",
  );
  process.exit(1);
}

const child = spawn(command, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    APP_VARIANT: variant,
    EXPO_PUBLIC_APP_VARIANT: variant,
  },
  shell: true,
});

child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 1);
});
