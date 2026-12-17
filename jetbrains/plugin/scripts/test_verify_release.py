"""Regression fixtures for the release archive validator."""
import io
import json
import struct
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from verify_release import PLATFORMS, PLUGIN_CLASS, verify


class ReleaseArchiveTest(unittest.TestCase):
    def make_archive(self, directory, *, since="262", major=69, omit=None,
                     plugin_id="ai.kilocode.jetbrains"):
        descriptor = f"""<idea-plugin><id>{plugin_id}</id><version>5.19.7</version>
          <idea-version since-build="{since}" until-build="262.*"/>
          <depends>com.intellij.modules.platform</depends>
          <depends>com.intellij.modules.jcef</depends>
          <depends>org.jetbrains.plugins.terminal</depends></idea-plugin>"""
        jar_buffer = io.BytesIO()
        with ZipFile(jar_buffer, "w") as jar:
            jar.writestr("META-INF/plugin.xml", descriptor)
            jar.writestr(PLUGIN_CLASS, struct.pack(">IHH", 0xCAFEBABE, 0, major))
        entries = {
            "lib/plugin.jar": jar_buffer.getvalue(),
            "runtime/extension.js": "host",
            "runtime/package.json": "{}",
            "kilocode/package.json": json.dumps({"main": "./dist/extension.js", "version": "5.19.7"}),
            "kilocode/dist/extension.js": "extension",
            "kilocode/webview-ui/build/assets/index.js": "webview",
            "platform.txt": "native.node\n",
            **{f"node_modules/native.node{platform}": "native" for platform in PLATFORMS},
        }
        path = Path(directory) / "plugin.zip"
        with ZipFile(path, "w") as archive:
            for name, value in entries.items():
                if name != omit:
                    archive.writestr("Kilo Code/" + name, value)
        return path

    def test_complete_package(self):
        with tempfile.TemporaryDirectory() as directory:
            verify(self.make_archive(directory))

    def test_missing_host(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "Missing or empty payload"):
                verify(self.make_archive(directory, omit="runtime/extension.js"))

    def test_missing_native_platform(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "Missing native payload"):
                verify(self.make_archive(directory, omit="node_modules/native.nodedarwin-arm64"))

    def test_reject_legacy_descriptor(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "compatibility"):
                verify(self.make_archive(directory, since="253"))

    def test_reject_legacy_bytecode(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "Java 25"):
                verify(self.make_archive(directory, major=65))

    def test_reject_changed_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "Plugin ID changed"):
                verify(self.make_archive(directory, plugin_id="pro.ivol.kilocode5.jetbrains"))


if __name__ == "__main__":
    unittest.main()
