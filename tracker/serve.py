"""Opens the app with the player tracker's data in a browser, for work on the code. The Mac app (mac/) does the same in its own
window. Updates the data if the PFF files changed, then serves both on this computer only (127.0.0.1). Standard library only.

  python3 tracker/serve.py ~/Downloads/pff [--app DIR] [--port 8027] [--no-open]
"""
import argparse
import functools
import http.server
import os
import sys
import threading
import webbrowser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import history  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, data=None, **kw):
        self.data = data
        super().__init__(*args, **kw)

    def translate_path(self, path):
        if path.split('?')[0].startswith('/local/'):
            home, self.directory = self.directory, self.data
            try:
                return super().translate_path(path[len('/local'):])
            finally:
                self.directory = home
        return super().translate_path(path)

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')   # the data and the app change in place
        super().end_headers()

    def log_message(self, *args):
        pass


Handler.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.json': 'application/json',
                          '.css': 'text/css', '.webp': 'image/webp', '.ttf': 'font/ttf'}


def server(app, data, port):
    return http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=app, data=data))


def main():
    a = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    a.add_argument('root')
    a.add_argument('--app', default=next((p for p in (HERE + '/app', HERE + '/../app') if os.path.isdir(p)), HERE + '/app'))
    a.add_argument('--port', type=int, default=8027)   # keep it the same: the browser stores your board per address
    a.add_argument('--no-open', action='store_true')
    o = a.parse_args()
    root = os.path.abspath(os.path.expanduser(o.root))
    print('Checking your PFF files…', flush=True)
    history.main([root, '--prospects', os.path.join(o.app, 'data', 'prospects.json')])
    url = 'http://localhost:%d/#players' % o.port
    try:
        s = server(os.path.abspath(o.app), history.home() + '/data', o.port)
    except OSError:
        print('The tracker is already open, or something else uses port %d. Opening %s' % (o.port, url))
        if not o.no_open:
            webbrowser.open(url)
        return
    print('The tracker is open at %s\nLeave this window open while you use it. Close it to stop.' % url, flush=True)
    if not o.no_open:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
