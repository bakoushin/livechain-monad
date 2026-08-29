import { decodeEventLog } from "viem";
import { frameCast2Abi, FRAME_TOPIC, STREAM_META_TOPIC } from "./abi";

export interface RawLog {
  topics: readonly string[];
  data: string;
  blockNumber?: string | bigint | null;
}

export interface FrameLog {
  streamId: bigint;
  seq: number;
  sentAtMs: number;
  payload: Uint8Array;
}

export interface StreamMetaLog {
  streamId: bigint;
  owner: `0x${string}`;
  width: number;
  height: number;
  bpp: number;
  name: string;
}

// Hand-rolled hot-path decode. Offsets verified in the study (HANDOFF.md §3):
// Frame(uint256 indexed streamId, uint32 seq, uint64 sentAtMs, bytes data)
//   topics[1] = streamId
//   data (hex chars after 0x): [seq 0..64][sentAtMs 64..128][offset 128..192]
//                              [length 192..256][payload 256..256+len*2]
export function decodeFrameLog(log: RawLog): FrameLog | null {
  if (log.topics[0] !== FRAME_TOPIC || !log.topics[1]) return null;
  const b = log.data.startsWith("0x") ? log.data.slice(2) : log.data;
  if (b.length < 256) return null;
  const len = parseInt(b.slice(192, 256), 16);
  if (!Number.isFinite(len) || b.length < 256 + len * 2) return null;
  const payload = new Uint8Array(len);
  for (let i = 0, o = 256; i < len; i++, o += 2) {
    payload[i] = parseInt(b.slice(o, o + 2), 16);
  }
  return {
    streamId: BigInt(log.topics[1]),
    seq: parseInt(b.slice(0, 64), 16),
    sentAtMs: parseInt(b.slice(64, 128), 16),
    payload,
  };
}

// Rare path (once per stream + re-announces) — viem does the string decoding.
export function decodeStreamMetaLog(log: RawLog): StreamMetaLog | null {
  if (log.topics[0] !== STREAM_META_TOPIC) return null;
  try {
    const { args } = decodeEventLog({
      abi: frameCast2Abi,
      eventName: "StreamMeta",
      topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      data: log.data as `0x${string}`,
    });
    return {
      streamId: args.streamId,
      owner: args.owner,
      width: args.width,
      height: args.height,
      bpp: args.bpp,
      name: args.name,
    };
  } catch {
    return null;
  }
}
