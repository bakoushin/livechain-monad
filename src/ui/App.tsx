import { useEffect, useState } from "react";
import { startRegistry, useRegistry } from "../watch/registry";
import { Broadcaster } from "./Broadcaster";
import { Player } from "./Player";
import { StreamGrid } from "./StreamGrid";
import { WalletBar } from "./WalletBar";

export default function App() {
  const [openStream, setOpenStream] = useState<string | null>(null);
  const status = useRegistry((s) => s.status);

  useEffect(() => {
    startRegistry();
  }, []);

  return (
    <div className="app">
      <header>
        <div className="header-main">
          <h1>
            LiveChain <span className="badge">Monad testnet</span>
          </h1>
          <p className="tagline">
            Live video where the blockchain is the only thing between sender and viewer — frames are
            calldata, playback is event logs. No backend, no server, no CDN.
          </p>
        </div>
        <WalletBar />
      </header>

      {openStream && <Player streamKey={openStream} onClose={() => setOpenStream(null)} />}

      <section>
        <div className="section-head">
          <h2>Live now</h2>
          <span className={`conn conn-${status}`}>{status}</span>
        </div>
        <StreamGrid onOpen={setOpenStream} />
      </section>

      <section>
        <h2>Go live</h2>
        <Broadcaster />
      </section>

      <footer>
        Testnet-only. Frames are public and permanent. Never send real funds to anything on this
        page.
      </footer>
    </div>
  );
}
