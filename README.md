# Gunfight

A top-down voxel shooter for the browser, written from scratch in JavaScript.
Walls are matter: they are shot through, blown open and brought down.

Play it by serving this folder; there is nothing to build or install:

```sh
node tools/serve.mjs          # http://localhost:8080
```

`index.html` is the whole page. Every path in it is relative, so it can be
hosted under any path, over HTTPS or on localhost. It needs WebGL2 and module
workers. Once seen it opens with no connection. Saves and settings stay in the
browser.

What is and isn't there yet, against the game it follows, is in
[docs/parity](docs/parity/README.md).
