#!/usr/bin/env python3
"""Wheel helper: hands a steering wheel, pedals and gear stick to the game.

Safari (Dec 2026) only shows a web page the game controllers Apple's GameController framework knows,
Xbox and PlayStation pads: the owner's Logitech G923 never reached the page at all, though the Mac
reads it fine. So this little program reads the wheel straight from macOS (IOKit, no installs) and
answers the game on http://127.0.0.1:8735/wheel with what it sees, in the same shape as the
browser's own Gamepad: { pads: [ { id, axes: [-1..1], buttons: [true/false] } ] }.

Run it with:   python3 tools/wheel_helper.py
It needs nothing but the python3 that comes with the Mac's developer tools. Only this Mac can ask it
(it listens on 127.0.0.1), and all it ever says is where the wheel's axes and buttons are.
"""
import ctypes, ctypes.util, json, threading, http.server

PORT = 8735

iokit = ctypes.cdll.LoadLibrary(ctypes.util.find_library('IOKit'))
cf = ctypes.cdll.LoadLibrary(ctypes.util.find_library('CoreFoundation'))
vp = ctypes.c_void_p
UTF8 = 0x08000100

def fn(lib, name, res, args):
    f = getattr(lib, name); f.restype = res; f.argtypes = args; return f

CFStringCreate = fn(cf, 'CFStringCreateWithCString', vp, [vp, ctypes.c_char_p, ctypes.c_uint32])
CFStringGetCString = fn(cf, 'CFStringGetCString', ctypes.c_bool, [vp, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32])
CFNumberCreate = fn(cf, 'CFNumberCreate', vp, [vp, ctypes.c_int, vp])
CFNumberGetValue = fn(cf, 'CFNumberGetValue', ctypes.c_bool, [vp, ctypes.c_int, vp])
CFDictionaryCreate = fn(cf, 'CFDictionaryCreate', vp, [vp, vp, vp, ctypes.c_long, vp, vp])
CFArrayCreate = fn(cf, 'CFArrayCreate', vp, [vp, vp, ctypes.c_long, vp])
CFArrayGetCount = fn(cf, 'CFArrayGetCount', ctypes.c_long, [vp])
CFArrayGetValueAtIndex = fn(cf, 'CFArrayGetValueAtIndex', vp, [vp, ctypes.c_long])
CFGetTypeID = fn(cf, 'CFGetTypeID', ctypes.c_ulong, [vp])
CFStringGetTypeID = fn(cf, 'CFStringGetTypeID', ctypes.c_ulong, [])
CFNumberGetTypeID = fn(cf, 'CFNumberGetTypeID', ctypes.c_ulong, [])
CFRunLoopGetCurrent = fn(cf, 'CFRunLoopGetCurrent', vp, [])
CFRunLoopRun = fn(cf, 'CFRunLoopRun', None, [])
kMode = vp.in_dll(cf, 'kCFRunLoopDefaultMode')
kKeyCB = ctypes.addressof(ctypes.c_char.in_dll(cf, 'kCFTypeDictionaryKeyCallBacks'))
kValCB = ctypes.addressof(ctypes.c_char.in_dll(cf, 'kCFTypeDictionaryValueCallBacks'))
kArrCB = ctypes.addressof(ctypes.c_char.in_dll(cf, 'kCFTypeArrayCallBacks'))

ManagerCreate = fn(iokit, 'IOHIDManagerCreate', vp, [vp, ctypes.c_uint32])
ManagerMatchMany = fn(iokit, 'IOHIDManagerSetDeviceMatchingMultiple', None, [vp, vp])
ManagerSchedule = fn(iokit, 'IOHIDManagerScheduleWithRunLoop', None, [vp, vp, vp])
ManagerOpen = fn(iokit, 'IOHIDManagerOpen', ctypes.c_int32, [vp, ctypes.c_uint32])
DeviceCB = ctypes.CFUNCTYPE(None, vp, ctypes.c_int32, vp, vp)
ValueCB = ctypes.CFUNCTYPE(None, vp, ctypes.c_int32, vp, vp)
ManagerOnMatch = fn(iokit, 'IOHIDManagerRegisterDeviceMatchingCallback', None, [vp, DeviceCB, vp])
ManagerOnRemove = fn(iokit, 'IOHIDManagerRegisterDeviceRemovalCallback', None, [vp, DeviceCB, vp])
ManagerOnValue = fn(iokit, 'IOHIDManagerRegisterInputValueCallback', None, [vp, ValueCB, vp])
DeviceProp = fn(iokit, 'IOHIDDeviceGetProperty', vp, [vp, vp])
DeviceElements = fn(iokit, 'IOHIDDeviceCopyMatchingElements', vp, [vp, vp, ctypes.c_uint32])
DeviceGetValue = fn(iokit, 'IOHIDDeviceGetValue', ctypes.c_int32, [vp, vp, ctypes.POINTER(vp)])
ElemPage = fn(iokit, 'IOHIDElementGetUsagePage', ctypes.c_uint32, [vp])
ElemUsage = fn(iokit, 'IOHIDElementGetUsage', ctypes.c_uint32, [vp])
ElemType = fn(iokit, 'IOHIDElementGetType', ctypes.c_uint32, [vp])
ElemMin = fn(iokit, 'IOHIDElementGetLogicalMin', ctypes.c_long, [vp])
ElemMax = fn(iokit, 'IOHIDElementGetLogicalMax', ctypes.c_long, [vp])
ElemDevice = fn(iokit, 'IOHIDElementGetDevice', vp, [vp])
ValueElement = fn(iokit, 'IOHIDValueGetElement', vp, [vp])
ValueInt = fn(iokit, 'IOHIDValueGetIntegerValue', ctypes.c_long, [vp])

def cfstr(s): return CFStringCreate(None, s.encode(), UTF8)
def cfnum(n):
    x = ctypes.c_int32(n); return CFNumberCreate(None, 3, ctypes.byref(x))
def prop(dev, key):
    v = DeviceProp(dev, cfstr(key))
    if not v: return None
    if CFGetTypeID(v) == CFStringGetTypeID():
        buf = ctypes.create_string_buffer(256)
        return buf.value.decode('utf-8', 'replace') if CFStringGetCString(v, buf, 256, UTF8) else None
    if CFGetTypeID(v) == CFNumberGetTypeID():
        x = ctypes.c_int64(0); CFNumberGetValue(v, 4, ctypes.byref(x)); return x.value
    return None

# the axes a wheel uses: X, Y, Z, Rx, Ry, Rz, slider, dial, wheel, hat on the Generic Desktop page,
# and the Simulation page's own (accelerator, brake, clutch, steering)
def is_axis(page, usage): return (page == 1 and 0x30 <= usage <= 0x39) or page == 2
lock = threading.Lock()
devices = {}   # device pointer -> { id, axes: {(page, usage): [value, min, max]}, buttons: {n: bool} }

def axis_value(a):
    v, lo, hi = a
    return 0.0 if hi <= lo else round(2.0 * (v - lo) / (hi - lo) - 1.0, 4)

@DeviceCB
def on_match(ctx, res, sender, dev):
    name = prop(dev, 'Product') or 'Wheel'
    pad = { 'id': name + ' (wheel helper, Vendor: %04x Product: %04x)' % (prop(dev, 'VendorID') or 0, prop(dev, 'ProductID') or 0),
            'axes': {}, 'buttons': {} }
    els = DeviceElements(dev, None, 0)
    for i in range(CFArrayGetCount(els) if els else 0):
        el = CFArrayGetValueAtIndex(els, i)
        page, usage, kind = ElemPage(el), ElemUsage(el), ElemType(el)
        if kind not in (1, 2, 3): continue                 # inputs only
        now = vp()
        cur = ValueInt(now) if DeviceGetValue(dev, el, ctypes.byref(now)) == 0 and now else None
        if page == 9 and usage > 0:
            pad['buttons'][usage] = bool(cur)
        elif is_axis(page, usage) and ElemMax(el) > ElemMin(el):
            lo, hi = ElemMin(el), ElemMax(el)
            pad['axes'][(page, usage)] = [cur if cur is not None else (lo + hi) / 2, lo, hi]
    with lock: devices[dev] = pad
    print('Found', name, '-', len(pad['axes']), 'axes,', len(pad['buttons']), 'buttons', flush=True)

@DeviceCB
def on_remove(ctx, res, sender, dev):
    with lock: pad = devices.pop(dev, None)
    if pad: print('Unplugged', pad['id'].split(' (')[0], flush=True)

@ValueCB
def on_value(ctx, res, sender, value):
    el = ValueElement(value); dev = ElemDevice(el)
    page, usage, v = ElemPage(el), ElemUsage(el), ValueInt(value)
    with lock:
        pad = devices.get(dev)
        if not pad: return
        if page == 9 and usage > 0: pad['buttons'][usage] = bool(v)
        elif (page, usage) in pad['axes']: pad['axes'][(page, usage)][0] = v

def snapshot():
    with lock:
        out = []
        for pad in devices.values():
            nb = max(pad['buttons']) if pad['buttons'] else 0
            out.append({ 'id': pad['id'],
                         'axes': [axis_value(pad['axes'][k]) for k in sorted(pad['axes'])],
                         'buttons': [bool(pad['buttons'].get(n)) for n in range(1, nb + 1)] })
        return out

# Safari will not let the https website fetch() from this Mac, but it does still load a picture from
# 127.0.0.1 (WebKit's mixed content rule, 2025). So /img?k=n answers with a tiny PNG whose size carries
# twelve bits: width 1 + the low six, height 1 + the high six (never over 64 x 64, so a picture costs
# Safari nothing to look at; at 4096 x 4096 it read the wheel three times a second):
#   k=0           1 + how many axes and 1 + how many buttons, as width and height (1 x 1: no wheel)
#   k=1, 2, ...   one axis each, -1..1 as 0..4095
#   after those   12 buttons each
import functools, struct, zlib
@functools.lru_cache(maxsize=None)
def png(w, h):
    # a plain black-and-white PNG of w x h. (It was a 1 x 1 GIF on a w x h screen: Chrome took the
    # screen's size, but Safari the picture's own, so Safari always read 1 x 1, "no wheel".)
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    rows = b''.join(b'\x00' + bytes((w + 7) // 8) for _ in range(h))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 1, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))

def numbers(k):
    pads = snapshot()
    if not pads: return 1, 1
    p = pads[0]; axes, buttons = p['axes'], p['buttons']
    if k == 0: return 1 + min(63, len(axes)), 1 + min(63, len(buttons))
    if k <= len(axes): v = max(0, min(4095, round((axes[k - 1] + 1) / 2 * 4095)))
    else:
        first = (k - len(axes) - 1) * 12
        v = sum(1 << j for j in range(12) if first + j < len(buttons) and buttons[first + j])
    return 1 + (v & 63), 1 + (v >> 6)

# Who asks, and how, for the log: { 'Safari pictures': 120, ... } in the last ten seconds. A line is
# written only when the askers change (a game opened, a game shut), so the log stays small.
asked = {}
asked_lock = threading.Lock()
def count(who):
    with asked_lock: asked[who] = asked.get(who, 0) + 1
def tell_who_asked():
    import time
    before = None
    while True:
        time.sleep(10)
        with asked_lock: now = dict(asked); asked.clear()
        if sorted(now) != before:
            before = sorted(now)
            print('Asked by', ', '.join('%s (%d in 10 s)' % kv for kv in sorted(now.items())) or 'nobody', flush=True)

class Answer(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        ua = self.headers.get('User-Agent', '')
        who = 'Chrome' if 'Chrome' in ua else 'Safari' if 'Safari' in ua else 'other'
        count(who + (' pictures' if self.path.startswith('/img') else ' fetch'))
        if self.path.startswith('/img'):
            from urllib.parse import urlparse, parse_qs
            try: k = int(parse_qs(urlparse(self.path).query).get('k', ['0'])[0])
            except ValueError: k = 0
            body = png(*numbers(k))
            self.send_response(200); self.send_header('Content-Type', 'image/png'); self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body); return
        body = json.dumps({ 'pads': snapshot() }).encode() if self.path.startswith('/wheel') else b'{}'
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(body)))
        self.end_headers(); self.wfile.write(body)
    do_OPTIONS = do_GET
    def log_message(self, *a): pass
    def log_error(self, *a): count('bad request')   # (an https knock lands here)

def main():
    m = ManagerCreate(None, 0)
    # joysticks (wheels show up as these), game pads and multi-axis controllers
    wants = []
    for usage in (4, 5, 8):
        keys = (vp * 2)(cfstr('DeviceUsagePage'), cfstr('DeviceUsage'))
        vals = (vp * 2)(cfnum(1), cfnum(usage))
        wants.append(CFDictionaryCreate(None, keys, vals, 2, kKeyCB, kValCB))
    ManagerMatchMany(m, CFArrayCreate(None, (vp * len(wants))(*wants), len(wants), kArrCB))
    ManagerOnMatch(m, on_match, None); ManagerOnRemove(m, on_remove, None); ManagerOnValue(m, on_value, None)
    ManagerSchedule(m, CFRunLoopGetCurrent(), kMode)
    ManagerOpen(m, 0)
    try: server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Answer)
    except OSError:
        print('The wheel helper is already on (it may start by itself when the Mac starts). You can close this window.')
        return
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Thread(target=tell_who_asked, daemon=True).start()
    print('Wheel helper is on. Leave this window open while you play.', flush=True)
    CFRunLoopRun()

if __name__ == '__main__':
    main()
