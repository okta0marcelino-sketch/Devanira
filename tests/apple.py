"""Offline consistency checks. Use the separate macOS workflow for xcodebuild."""
import json
import plistlib
from pathlib import Path
from struct import unpack
from xml.etree import ElementTree


def check_runner():
    ios = Path("mobile/ios")
    runner = ios / "Runner"
    info = plistlib.loads((runner / "Info.plist").read_bytes())
    assert info["CFBundleDisplayName"] == "Devanira"
    assert not info.get("NSAppTransportSecurity", {}).get("NSAllowsArbitraryLoads")
    project = (ios / "Runner.xcodeproj/project.pbxproj").read_text()
    for name, count in (("DebugProfile", 2), ("Release", 1)):
        file = "Runner/" + name + ".entitlements"
        assert project.count("CODE_SIGN_ENTITLEMENTS = " + file + ";") == count
        for platform in ["ios", "macos"]:
            permissions = plistlib.loads((Path("mobile") / platform / file).read_bytes())
            assert permissions["keychain-access-groups"] == []
    for board in runner.rglob("*.storyboard"):
        ElementTree.parse(board)
    images = runner / "Assets.xcassets/AppIcon.appiconset"
    slots = json.loads((images / "Contents.json").read_text())["images"]
    assert any(entry["size"] == "1024x1024" for entry in slots)
    for entry in slots:
        body = (images / entry["filename"]).read_bytes()
        assert body[:8] == b"\x89PNG\r\n\x1a\n"
        n = float(entry["size"].split("x")[0]) * int(entry["scale"][0])
        assert unpack(">II", body[16:24]) == (n, n)
        assert body[25] == 2 and b"tRNS" not in body
    print(f"PASS iOS metadata, storyboards, Keychain declarations and {len(slots)} opaque app icon slots")


if __name__ == "__main__":
    check_runner()
