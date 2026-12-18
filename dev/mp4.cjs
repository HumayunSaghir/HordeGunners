// Minimal MP4 writer for one H.264 track (no sound): frames is [{ data: Buffer, key: boolean }], avcC the decoder description.
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b }
const box = (type, ...parts) => { const body = Buffer.concat(parts.map(p => Buffer.isBuffer(p) ? p : Buffer.from(p))); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]) }
const full = (type, flags, ...p) => box(type, u32(flags), ...p)
const matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32))
module.exports = (frames, avcC, W, H, fps) => {
  const ts = fps * 512, tick = 512, dur = frames.length * tick
  const ftyp = box('ftyp', 'isom', u32(512), 'isomiso2avc1mp41')
  const entry = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff),
    box('avcC', avcC), box('colr', 'nclx', u16(1), u16(1), u16(1), [0]))
  const keys = frames.map((f, i) => f.key ? i + 1 : 0).filter(Boolean)
  const moov = offset => box('moov',
    full('mvhd', 0, u32(0), u32(0), u32(ts), u32(dur), u32(0x10000), u16(0x100), Buffer.alloc(10), matrix, Buffer.alloc(24), u32(2)),
    box('trak',
      full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(dur), Buffer.alloc(8), u32(0), u32(0), matrix, u32(W * 65536), u32(H * 65536)),
      box('mdia', full('mdhd', 0, u32(0), u32(0), u32(ts), u32(dur), u16(0x55c4), u16(0)), full('hdlr', 0, u32(0), 'vide', Buffer.alloc(12), 'VideoHandler\0'),
        box('minf', full('vmhd', 1, Buffer.alloc(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1), u32(frames.length), u32(tick)), full('stss', 0, u32(keys.length), ...keys.map(u32)),
            full('stsc', 0, u32(1), u32(1), u32(frames.length), u32(1)), full('stsz', 0, u32(0), u32(frames.length), ...frames.map(f => u32(f.data.length))), full('stco', 0, u32(1), u32(offset)))))))
  const offset = ftyp.length + moov(0).length + 8
  return Buffer.concat([ftyp, moov(offset), box('mdat', ...frames.map(f => f.data))])
}
