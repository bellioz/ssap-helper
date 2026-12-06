#!/usr/bin/env python3
"""Print the Chrome extension ID from a CRX3 file.

The ID is the first 16 bytes of the CRX3 signed header's crx_id, with each
nibble mapped 0-f -> a-p. No third-party modules are required.
"""

import sys


def varint(buf, index):
    value = 0
    shift = 0
    while True:
        byte = buf[index]
        index += 1
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value, index
        shift += 7


def fields(buf):
    index = 0
    while index < len(buf):
        key, index = varint(buf, index)
        field, wire = key >> 3, key & 7
        if wire == 0:
            value, index = varint(buf, index)
            yield field, wire, value
        elif wire == 2:
            length, index = varint(buf, index)
            yield field, wire, buf[index:index + length]
            index += length
        elif wire == 1:
            index += 8
            yield field, wire, None
        elif wire == 5:
            index += 4
            yield field, wire, None
        else:
            raise ValueError("unsupported wire type %d" % wire)


def extension_id(path):
    with open(path, "rb") as handle:
        data = handle.read()

    if data[:4] != b"Cr24":
        raise ValueError("not a CRX file")

    version = int.from_bytes(data[4:8], "little")
    if version != 3:
        raise ValueError("unsupported CRX version %d" % version)

    header_length = int.from_bytes(data[8:12], "little")
    header = data[12:12 + header_length]

    signed = next(
        value for field, wire, value in fields(header)
        if field == 10000 and wire == 2
    )
    crx_id = next(
        value for field, wire, value in fields(signed)
        if field == 1 and wire == 2
    )

    if len(crx_id) != 16:
        raise ValueError("unexpected crx_id length")

    return "".join(
        chr(ord("a") + nibble)
        for byte in crx_id
        for nibble in (byte >> 4, byte & 15)
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: extension-id.py <file.crx>")
    print(extension_id(sys.argv[1]))
