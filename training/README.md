# How to Train the Room Planner AI on Your Laptop (Easy Guide)

No heavy downloads, no GPU needed, and your laptop will stay smooth and cool.

- **Time needed:** ~1 to 2 minutes
- **Laptop load:** Uses 4 CPU threads max (leaves the other 4 threads free so Windows/browser never lag) and under 200 MB of your 16 GB RAM.
- **Output:** One tiny file called `spatial_civilization_ai.json` (about 500 KB) that runs directly inside your web browser (using your GPU via WebGPU if available, or fast browser CPU automatically).

## Windows (3 Simple Steps)
1. If you don't already have Python, download it from **https://www.python.org/downloads/** and tick **"Add python.exe to PATH"** during install.
2. Put `train_spatial_ai.py` and `RUN_ON_WINDOWS.bat` in any folder (for example `Desktop\room-ai`).
3. Double-click **`RUN_ON_WINDOWS.bat`**.
   - It installs `numpy` automatically the first time, trains with 5-fold cross-checking and 3 repetition passes, and saves **`spatial_civilization_ai.json`** right next to it.

## Mac or Linux
Open Terminal in the folder and run:
```bash
bash run_on_mac_linux.sh
```

## Load Into the Website
In the Room Planner app, click **"AI Model"** in the top bar (or in the Guided Builder review screen) and upload `spatial_civilization_ai.json`.
