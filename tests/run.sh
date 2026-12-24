#!/bin/bash
# (CPU drawing: the Linux GPU path leaves parts of earlier pages on a canvas; macOS draws with Core Graphics)
# Runs a test in WebKitGTK on a virtual screen, with the first Python that has the GTK bindings
for p in "$PYTHON" /usr/bin/python3 /usr/bin/python3.12 /usr/bin/python3.13; do
  [ -n "$p" ] && env -u PYTHONPATH "$p" -c "import gi" 2>/dev/null && break
done
exec xvfb-run -a -s "-screen 0 1400x900x24" env -u PYTHONPATH GDK_BACKEND=x11 NO_AT_BRIDGE=1 WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_SKIA_ENABLE_CPU_RENDERING=1 timeout ${T:-280} "$p" "$@"
