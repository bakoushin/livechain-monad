// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract FrameCast2 {
    // streamId indexed so a viewer subscribes to ONE stream cheaply.
    event Frame(uint256 indexed streamId, uint32 seq, uint64 sentAtMs, bytes data);

    // Discovery + how to decode the pixels. Emitted once when a stream starts
    // (and periodically re-announced so late joiners catch it within the
    // 100-block eth_getLogs backfill window).
    event StreamMeta(
        uint256 indexed streamId, address indexed owner,
        uint16 width, uint16 height, uint8 bpp, string name
    );

    function frame(uint256 streamId, uint32 seq, uint64 sentAtMs, bytes calldata data) external {
        emit Frame(streamId, seq, sentAtMs, data);
    }

    function announce(uint256 streamId, uint16 w, uint16 h, uint8 bpp, string calldata name) external {
        emit StreamMeta(streamId, msg.sender, w, h, bpp, name);
    }
}
