"""How the window of the disk image looks. Settings for dmgbuild (https://dmgbuild.readthedocs.io), run by mac/build.sh --dmg from the top folder."""
import time

from dmgbuild import core

# macOS can need a moment before it lets go of a disk image ("Volume failed to eject"). dmgbuild asks once at one place, so ask a few times
once = core.eject


def patient(device, force=False):
    for seconds in (0, 1, 2, 4, 8):
        time.sleep(seconds)
        code, said = once(device, force)
        if not code:
            break
    return code, said


core.eject = patient

app = defines['app']                     # noqa: F821  (dmgbuild passes `defines` in)

format = 'ULFO'                          # the smallest one every Mac since 10.11 opens
files = [app]
symlinks = {'Applications': '/Applications'}
icon = app + '/Contents/Resources/icon.icns'
background = 'mac/dmg-window.png'        # and dmg-window@2x.png beside it for sharp screens
window_rect = ((420, 260), (660, 448))
icon_size = 128
text_size = 14
grid_spacing = 90
icon_locations = {app.split('/')[-1]: (175, 205), 'Applications': (485, 205)}
