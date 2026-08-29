import { toEventSelector } from "viem";

export const frameCast2Abi = [
  {
    type: "event",
    name: "Frame",
    inputs: [
      { name: "streamId", type: "uint256", indexed: true },
      { name: "seq", type: "uint32", indexed: false },
      { name: "sentAtMs", type: "uint64", indexed: false },
      { name: "data", type: "bytes", indexed: false },
    ],
  },
  {
    type: "event",
    name: "StreamMeta",
    inputs: [
      { name: "streamId", type: "uint256", indexed: true },
      { name: "owner", type: "address", indexed: true },
      { name: "width", type: "uint16", indexed: false },
      { name: "height", type: "uint16", indexed: false },
      { name: "bpp", type: "uint8", indexed: false },
      { name: "name", type: "string", indexed: false },
    ],
  },
  {
    type: "function",
    name: "frame",
    stateMutability: "nonpayable",
    inputs: [
      { name: "streamId", type: "uint256" },
      { name: "seq", type: "uint32" },
      { name: "sentAtMs", type: "uint64" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "announce",
    stateMutability: "nonpayable",
    inputs: [
      { name: "streamId", type: "uint256" },
      { name: "w", type: "uint16" },
      { name: "h", type: "uint16" },
      { name: "bpp", type: "uint8" },
      { name: "name", type: "string" },
    ],
    outputs: [],
  },
] as const;

export const FRAME_TOPIC = toEventSelector("Frame(uint256,uint32,uint64,bytes)");
export const STREAM_META_TOPIC = toEventSelector(
  "StreamMeta(uint256,address,uint16,uint16,uint8,string)",
);
