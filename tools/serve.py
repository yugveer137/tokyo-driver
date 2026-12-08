#!/usr/bin/env python3
# The game's server for other devices on the home Wi-Fi (the owner's dad plays on his own
# device at http://<this Mac's address>:8732). Not the developer's server: `python3 -m
# http.server` hands out everything in the folder, and the folder also holds the money code
# and a QR picture with the creator password in it. This one serves the game and nothing
# else: the two pages, js/ and assets/. Anything else is "not found".
#
# A player who comes in this way is not the creator (#creator only works on localhost): he
# gets the sign-in page and the money screen like anybody else.
#
#   python3 tools/serve.py [port]        (8732 if no port is given)
import http.server
import os
import posixpath
import sys
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = {'/', '/index.html', '/ad.html'}
FOLDERS = ('/js/', '/assets/')


class GameOnly(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def wanted(self):
        """The path asked for, tidied (no query, no '..'), or None if it is not part of the game."""
        path = posixpath.normpath(urllib.parse.unquote(self.path.split('?', 1)[0].split('#', 1)[0]))
        if path in PAGES:
            return path
        if path.startswith(FOLDERS) and os.path.isfile(os.path.join(ROOT, path.lstrip('/'))):
            return path
        return None

    def do_GET(self):
        if self.wanted() is None:
            self.send_error(404, 'Not found')
            return
        super().do_GET()

    def do_HEAD(self):
        if self.wanted() is None:
            self.send_error(404, 'Not found')
            return
        super().do_HEAD()

    def list_directory(self, path):          # never a list of what is in a folder
        self.send_error(404, 'Not found')
        return None


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8732
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), GameOnly) as server:
        print('Bay Area Driver 1 for the home Wi-Fi on port', port)
        server.serve_forever()
