import { useEffect, useState } from "react";
import { useBroadcaster } from "../stream/broadcaster";
import { startRegistry, useRegistry } from "../watch/registry";
import { Broadcaster } from "./Broadcaster";
import { Player } from "./Player";
import { StreamGrid } from "./StreamGrid";
import { Toasts } from "./Toasts";
import { WalletBar } from "./WalletBar";

export default function App() {
  const [openStream, setOpenStream] = useState<string | null>(null);
  const status = useRegistry((s) => s.status);
  const broadcasting = useBroadcaster((s) => s.phase === "live");

  useEffect(() => {
    startRegistry();
  }, []);

  // going live closes any player you had open — the grid is hidden behind it
  useEffect(() => {
    if (broadcasting) setOpenStream(null);
  }, [broadcasting]);

  return (
    <div className="app">
      <header>
        <WalletBar />
        <div className="header-main">
          <h1>
            LiveChain <span className="badge">Monad testnet</span>
          </h1>
          <p className="tagline">
            Live video where the blockchain is the only thing between sender and viewer — frames are
            calldata, playback is event logs. No backend, no server, no CDN.
          </p>
        </div>
      </header>

      {openStream && <Player streamKey={openStream} onClose={() => setOpenStream(null)} />}

      {/* while you're broadcasting, the grid is noise — you're the stream */}
      {!broadcasting && (
        <section>
          <div className="section-head">
            <h2>Live now</h2>
            <span className={`conn conn-${status}`} title={`log subscription: ${status}`} />
          </div>
          <StreamGrid onOpen={setOpenStream} />
        </section>
      )}

      <section>
        <h2>Go live</h2>
        <Broadcaster />
      </section>

      <Toasts />
    </div>
  );
}
