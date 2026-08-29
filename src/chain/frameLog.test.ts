import { encodeAbiParameters, encodeEventTopics, toHex } from "viem";
import { describe, expect, it } from "vitest";
import { frameCast2Abi } from "./abi";
import { decodeFrameLog, decodeStreamMetaLog } from "./frameLog";

// Cross-check the hand-rolled hot-path decoder against viem's ABI encoder.
function makeFrameLog(streamId: bigint, seq: number, sentAtMs: number, payload: Uint8Array) {
  const topics = encodeEventTopics({
    abi: frameCast2Abi,
    eventName: "Frame",
    args: { streamId },
  });
  const data = encodeAbiParameters(
    [{ type: "uint32" }, { type: "uint64" }, { type: "bytes" }],
    [seq, BigInt(sentAtMs), toHex(payload)],
  );
  return { topics: topics as readonly string[], data };
}

describe("decodeFrameLog", () => {
  it("decodes a viem-encoded Frame log byte-for-byte", () => {
    const payload = new Uint8Array(1013).map((_, i) => (i * 7 + 1) & 255);
    const sentAt = 1_756_400_000_123;
    const log = makeFrameLog(42n, 12345, sentAt, payload);
    const f = decodeFrameLog(log)!;
    expect(f.streamId).toBe(42n);
    expect(f.seq).toBe(12345);
    expect(f.sentAtMs).toBe(sentAt);
    expect(f.payload).toEqual(payload);
  });

  it("handles a 160-bit streamId (session key address)", () => {
    const id = BigInt("0x8CEf805228473077cbe88763E3D5a69a7b82E8af");
    const log = makeFrameLog(id, 0, 1, new Uint8Array([0xab]));
    expect(decodeFrameLog(log)!.streamId).toBe(id);
  });

  it("rejects foreign and truncated logs", () => {
    const meta = encodeEventTopics({
      abi: frameCast2Abi,
      eventName: "StreamMeta",
      args: { streamId: 1n, owner: "0x8CEf805228473077cbe88763E3D5a69a7b82E8af" },
    });
    expect(decodeFrameLog({ topics: meta as readonly string[], data: "0x" })).toBeNull();
    const log = makeFrameLog(1n, 1, 1, new Uint8Array(100));
    expect(decodeFrameLog({ topics: log.topics, data: log.data.slice(0, 200) })).toBeNull();
  });
});

describe("decodeStreamMetaLog", () => {
  it("decodes width/height/bpp/name", () => {
    const topics = encodeEventTopics({
      abi: frameCast2Abi,
      eventName: "StreamMeta",
      args: { streamId: 7n, owner: "0x8CEf805228473077cbe88763E3D5a69a7b82E8af" },
    });
    const data = encodeAbiParameters(
      [{ type: "uint16" }, { type: "uint16" }, { type: "uint8" }, { type: "string" }],
      [90, 90, 4, "alex's cam"],
    );
    const m = decodeStreamMetaLog({ topics: topics as readonly string[], data })!;
    expect(m.streamId).toBe(7n);
    expect(m.owner.toLowerCase()).toBe("0x8cef805228473077cbe88763e3d5a69a7b82e8af");
    expect([m.width, m.height, m.bpp]).toEqual([90, 90, 4]);
    expect(m.name).toBe("alex's cam");
  });
});
