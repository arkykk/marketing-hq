# Big Fish social: tools for the weekly loop
Strategy: Marketing HQ project doc `claude/big-fish-social-strategy.md`.
- `tools/render.py`: carousels and images (1080x1350 JPG) from the slide specs in `posts.py`. Run in a folder with `posts.py`, `svg/`, `img/` and `r/` (photos). Needs playwright and a clone of arkykk/camp-spark-joy at /home/claude/camp-spark-joy (fonts, logo). `python render.py <key>` renders one post.
- `tools/reel.py`: vertical videos (1080x1920, original synthesised music). Needs opencv, numpy, ffmpeg. Source clips in `vid/`.
- `tools/posts.py`: the 28 Dec set, as examples of slide specs and captions.
- `used-media.csv`: every photo and clip already used. Check it before choosing, add to it after.
- Finished media goes in `public/media/<yyyy-mm>/`, pushed to this branch, and is posted from `https://raw.githubusercontent.com/arkykk/marketing-hq/<commit>/public/media/<yyyy-mm>/<file>`.
