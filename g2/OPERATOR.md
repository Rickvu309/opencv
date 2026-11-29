# G2b frame meter, operator run

Run this on the 2020 laptop, plugged in, in desktop Chrome at 100% zoom, with no other heavy tabs.

1. Open each link below. Click "Start 10 s measurement", then keep dragging cards across the columns (and onto the pills in the pill layout) until the timer ends.
2. Click "Copy JSON" and paste the result into the spike thread. Do this for all four links.
   - https://rickvu309.github.io/opencv/g2/?lib=pragmatic&layout=six&hl=overlay
   - https://rickvu309.github.io/opencv/g2/?lib=dndkit&layout=six&hl=overlay
   - https://rickvu309.github.io/opencv/g2/?lib=pragmatic&layout=pills&hl=overlay
   - https://rickvu309.github.io/opencv/g2/?lib=dndkit&layout=pills&hl=overlay
3. In the pill layout, drop one card on each pill and check that the pill's count goes up by one.

The pass line is `workMs.p95` under 16. `intervalMs.p95` shows dropped frames: at 60 Hz it should stay near 16.7, and at 120 Hz near 8.3.

The links use `hl=overlay`, the column highlight OC-07 would ship: a composited overlay instead of a repainted column. If time allows, also run the two `six` links without `&hl=overlay` for comparison.
