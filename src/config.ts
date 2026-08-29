const env = import.meta.env;

function req(name: string): string {
  const v = env[name];
  if (!v) throw new Error(`Missing env var ${name} — see .env.example`);
  return v;
}

export const CONFIG = {
  rpcUrl: req("VITE_RPC_URL"),
  wssUrl: req("VITE_WSS_URL"),
  contract: req("VITE_CONTRACT") as `0x${string}`,
};
