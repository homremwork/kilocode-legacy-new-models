#!/usr/bin/env python3
"""Verify the final IntelliJ 262 distribution, not just the compiled plugin."""
import argparse
import io
import json
import struct
import sys
import xml.etree.ElementTree as ET
from pathlib import PurePosixPath
from zipfile import ZipFile


PLUGIN_ID = "ai.kilocode.jetbrains"
PLUGIN_CLASS = "ai/kilocode/jetbrains/plugin/WecoderPlugin.class"
PLATFORMS = ("windows-x64", "linux-x64", "darwin-x64", "darwin-arm64")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(path):
    with ZipFile(path) as archive:
        files = [entry.filename for entry in archive.infolist() if not entry.is_dir()]
        names = set(files)
        require(len(files) == len(names), "Duplicate ZIP entries")
        require(all(not name.startswith("/") and ".." not in PurePosixPath(name).parts
                    for name in names), "Unsafe ZIP path")
        roots = {name.split("/", 1)[0] for name in names}
        require(roots == {"Kilo Code"}, f"Unexpected plugin roots: {sorted(roots)}")
        root = "Kilo Code/"

        def present(relative):
            name = root + relative
            require(name in names and archive.getinfo(name).file_size > 0,
                    f"Missing or empty payload: {relative}")
            return name

        present("runtime/extension.js")
        present("runtime/package.json")
        extension = json.loads(archive.read(present("kilocode/package.json")))
        main = PurePosixPath(extension["main"])
        require(not main.is_absolute() and ".." not in main.parts, "Invalid extension entry")
        present("kilocode/" + str(main))
        require(any(name.startswith(root + "kilocode/webview-ui/build/") and
                    name.endswith(".js") and archive.getinfo(name).file_size > 0
                    for name in names), "Missing webview JavaScript assets")

        manifest = archive.read(present("platform.txt")).decode("utf-8")
        native_paths = sorted({line.strip() for line in manifest.splitlines()
                               if line.strip() and not line.strip().startswith("#")})
        require(bool(native_paths), "Empty native platform manifest")

        def nonempty(relative):
            name = root + relative
            return name in names and archive.getinfo(name).file_size > 0

        missing = []
        for native_path in native_paths:
            native = PurePosixPath(native_path)
            require(not native.is_absolute() and
                    not any(part in (".", "..") for part in native_path.split("/")) and
                    "\\" not in native_path and ":" not in native_path,
                    f"Unsafe native manifest path: {native_path}")
            for platform in PLATFORMS:
                # Match PlatformFileInitializer: immutable suffixed file, recovery
                # copy, or an already present target. Validate every manifest entry,
                # not just whether each platform has at least one file somewhere.
                candidates = (
                    f"node_modules/{native_path}{platform}",
                    f"node_modules/native-modules/{platform}/{native_path}",
                    f"node_modules/{native_path}",
                )
                if not any(nonempty(candidate) for candidate in candidates):
                    missing.append(f"{platform}: {native_path}")
        require(not missing, "Missing native payload for manifest entries:\n" +
                "\n".join(missing))

        plugin_jars = []
        for name in sorted(names):
            if not name.startswith(root + "lib/") or not name.endswith(".jar"):
                continue
            # The plugin should use the IDE's own Kotlin standard library.
            require(not PurePosixPath(name).name.startswith("kotlin-stdlib"),
                    f"Unexpected bundled Kotlin runtime: {name}")
            with ZipFile(io.BytesIO(archive.read(name))) as jar:
                if PLUGIN_CLASS not in jar.namelist():
                    continue
                plugin_jars.append(name)
                descriptor = ET.fromstring(jar.read("META-INF/plugin.xml"))
                require(descriptor.findtext("id") == PLUGIN_ID, "Plugin ID changed")
                version = descriptor.find("idea-version")
                require(version is not None and version.get("since-build") == "262"
                        and version.get("until-build") == "262.*",
                        "Plugin compatibility must be 262 through 262.*")
                require(descriptor.findtext("version") == extension["version"],
                        "Plugin and extension versions differ")
                deps = {element.text for element in descriptor.findall("depends")}
                require({"com.intellij.modules.platform", "com.intellij.modules.jcef",
                         "org.jetbrains.plugins.terminal"}.issubset(deps),
                        "Missing required plugin dependencies")
                magic, _, major = struct.unpack(">IHH", jar.read(PLUGIN_CLASS)[:8])
                require(magic == 0xCAFEBABE and major == 69,
                        f"Expected Java 25 bytecode (69), got {major}")
        require(len(plugin_jars) == 1, f"Expected one plugin implementation JAR, got {plugin_jars}")
    print(f"Verified platform 262 release archive: {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    args = parser.parse_args()
    try:
        verify(args.archive)
    except (ValueError, KeyError, OSError, ET.ParseError, struct.error) as error:
        print(f"Release validation failed: {error}", file=sys.stderr)
        sys.exit(1)
