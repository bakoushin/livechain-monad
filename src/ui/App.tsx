import { useEffect, useState } from "react";
import { startRegistry, useRegistry } from "../watch/registry";
import { Player } from "./Player";
import { StreamGrid } from "./StreamGrid";

export default function App() {
  const [openStream, setOpenStream] = useState<string | null>(null);
  const status = useRegistry((s) => s.status);

  useEffect(() => {
    startRegistry();
  }, []);

  return (
    <div className="app">
      <header>
        <h1>
          LiveChain <span className="badge">Monad testnet</span>
        </h1>
        <p className="tagline">
          Live video where the blockchain is the only thing between sender and viewer — frames are
          calldata, playback is event logs. No backend, no server, no CDN.
        </p>
        <span className={`conn conn-${status}`}>{status}</span>
      </header>

      {openStream && <Player streamKey={openStream} onClose={() => setOpenStream(null)} />}

      <section>
        <h2>Live now</h2>
        <StreamGrid onOpen={setOpenStream} />
      </section>

      <section>
        <h2>Go live</h2>
        <div className="empty-state">Broadcasting UI lands next.</div>
      </section>

      <footer>
        Testnet-only. Frames are public and permanent. Never send real funds to anything on this
        page.
      </footer>
    </div>
  );
}
