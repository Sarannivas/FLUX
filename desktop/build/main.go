// Build tool for the F.L.U.X desktop apps.
//
//	cd desktop
//	go run ./build            # every platform
//	go run ./build windows    # only targets whose name contains "windows"
//
// Output goes to ../dist. Needs only Go (1.22+); it cross-compiles, so one
// machine builds Windows, Linux and macOS.
package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"fmt"
	"image"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/tc-hib/winres"
	"github.com/tc-hib/winres/version"
	"golang.org/x/image/draw"
)

const (
	appVersion = "1.0.0"
	appName    = "F.L.U.X"
	bundle     = "in.flux.linkexplorer"
)

// The web app files, relative to the project root.
var webFiles = []string{"index.html", "app.js", "rf.js", "charts.js", "styles.css",
	"vendor/jspdf.umd.min.js", "vendor/jspdf.plugin.autotable.min.js"}

type target struct{ goos, goarch, label string }

var targets = []target{
	{"windows", "amd64", "windows-x64"},
	{"windows", "arm64", "windows-arm64"},
	{"linux", "amd64", "linux-x64"},
	{"linux", "arm64", "linux-arm64"},
	{"darwin", "arm64", "macos-apple-silicon"},
	{"darwin", "amd64", "macos-intel"},
}

var (
	desk, root, dist string
	icon512          image.Image
)

func main() {
	var err error
	desk, err = os.Getwd()
	must(err)
	if _, err := os.Stat(filepath.Join(desk, "main.go")); err != nil {
		fail("run this from the desktop folder:  cd desktop && go run ./build")
	}
	root = filepath.Dir(desk)
	dist = filepath.Join(root, "dist")
	must(os.MkdirAll(dist, 0o755))

	copyWeb()
	f, err := os.Open(filepath.Join(desk, "icon.png"))
	must(err)
	icon512, err = png.Decode(f)
	f.Close()
	must(err)
	windowsResources()

	filter := strings.Join(os.Args[1:], " ")
	for _, t := range targets {
		if filter != "" && !strings.Contains(t.label, filter) {
			continue
		}
		bin := build(t)
		switch t.goos {
		case "windows":
			out := filepath.Join(dist, "FLUX-"+appVersion+"-"+t.label+".exe")
			must(os.Rename(bin, out))
			report(out)
		case "linux":
			packLinux(t, bin)
		case "darwin":
			packMac(t, bin)
		}
	}
	fmt.Println("done ->", dist)
}

// copyWeb refreshes desktop/web from the project root (go:embed reads it).
func copyWeb() {
	web := filepath.Join(desk, "web")
	must(os.RemoveAll(web))
	for _, f := range webFiles {
		b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(f)))
		must(err)
		dst := filepath.Join(web, filepath.FromSlash(f))
		must(os.MkdirAll(filepath.Dir(dst), 0o755))
		must(os.WriteFile(dst, b, 0o644))
	}
	fmt.Println("web files copied:", len(webFiles))
}

// windowsResources writes rsrc_windows_*.syso (icon, version info, manifest),
// which `go build` links into the Windows executables automatically.
func windowsResources() {
	rs := winres.ResourceSet{}
	ico, err := winres.NewIconFromResizedImage(icon512, nil)
	must(err)
	must(rs.SetIcon(winres.Name("APPICON"), ico))
	rs.SetManifest(winres.AppManifest{
		Identity:            winres.AssemblyIdentity{Name: bundle},
		Description:         appName + " - Frequency & Link Utility eXplorer",
		DPIAwareness:        winres.DPIPerMonitorV2,
		UseCommonControlsV6: true,
	})
	vi := winresVersion()
	rs.SetVersionInfo(vi)
	for _, arch := range []winres.Arch{winres.ArchAMD64, winres.ArchARM64} {
		name := filepath.Join(desk, "rsrc_windows_"+string(arch)+".syso")
		f, err := os.Create(name)
		must(err)
		must(rs.WriteObject(f, arch))
		f.Close()
	}
}

func build(t target) string {
	ext := ""
	if t.goos == "windows" {
		ext = ".exe"
	}
	out := filepath.Join(dist, ".tmp-"+t.label+ext)
	ld := "-s -w"
	if t.goos == "windows" {
		ld += " -H windowsgui" // no console window
	}
	cmd := exec.Command("go", "build", "-trimpath", "-ldflags", ld, "-o", out, ".")
	cmd.Dir = desk
	cmd.Env = append(os.Environ(), "GOOS="+t.goos, "GOARCH="+t.goarch, "CGO_ENABLED=0")
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	fmt.Println("building", t.label)
	must(cmd.Run())
	return out
}

/* ------------------------------------------------------------ packaging */

type entry struct {
	name string
	data []byte
	mode int64
}

const desktopEntry = `[Desktop Entry]
Type=Application
Name=F.L.U.X
GenericName=RF link budget
Comment=Frequency & Link Utility eXplorer
Exec=FLUX_BIN
Icon=FLUX_ICON
Terminal=false
Categories=Science;Engineering;Network;
`

const installSh = `#!/bin/sh
# Adds F.L.U.X to your applications menu (current user only, no sudo).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
bin="$HOME/.local/bin"; apps="$HOME/.local/share/applications"; icons="$HOME/.local/share/icons"
mkdir -p "$bin" "$apps" "$icons"
cp "$here/flux" "$bin/flux"; chmod 755 "$bin/flux"
cp "$here/flux.png" "$icons/flux.png"
sed -e "s|FLUX_BIN|$bin/flux|" -e "s|FLUX_ICON|$icons/flux.png|" "$here/flux.desktop" > "$apps/flux.desktop"
echo "Installed. Start it from the applications menu, or run: $bin/flux"
`

const linuxReadme = `F.L.U.X - Frequency & Link Utility eXplorer  (Linux)

Run:      ./flux
Install:  ./install.sh   (adds it to your applications menu, no sudo)

It opens in Chrome / Chromium / Edge / Brave as an app window if one is
installed, otherwise in your default browser. Close the window to quit.
`

func packLinux(t target, bin string) {
	b, err := os.ReadFile(bin)
	must(err)
	os.Remove(bin)
	dir := "FLUX-" + appVersion + "-" + t.label + "/"
	files := []entry{
		{dir + "flux", b, 0o755},
		{dir + "install.sh", []byte(installSh), 0o755},
		{dir + "flux.desktop", []byte(desktopEntry), 0o644},
		{dir + "flux.png", pngBytes(resize(icon512, 256)), 0o644},
		{dir + "README.txt", []byte(linuxReadme), 0o644},
	}
	out := filepath.Join(dist, "FLUX-"+appVersion+"-"+t.label+".tar.gz")
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	now := time.Now()
	must(tw.WriteHeader(&tar.Header{Typeflag: tar.TypeDir, Name: dir, Mode: 0o755, ModTime: now}))
	for _, e := range files {
		must(tw.WriteHeader(&tar.Header{Typeflag: tar.TypeReg, Name: e.name, Mode: e.mode, Size: int64(len(e.data)), ModTime: now}))
		_, err := tw.Write(e.data)
		must(err)
	}
	must(tw.Close())
	must(gz.Close())
	must(os.WriteFile(out, buf.Bytes(), 0o644))
	report(out)
}

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>F.L.U.X</string>
  <key>CFBundleDisplayName</key><string>F.L.U.X</string>
  <key>CFBundleIdentifier</key><string>BUNDLE</string>
  <key>CFBundleVersion</key><string>VERSION</string>
  <key>CFBundleShortVersionString</key><string>VERSION</string>
  <key>CFBundleExecutable</key><string>FLUX</string>
  <key>CFBundleIconFile</key><string>flux</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`

const macReadme = `F.L.U.X - Frequency & Link Utility eXplorer  (macOS)

1. Unzip and drag FLUX.app into Applications.
2. The app is not notarised by Apple, so the first launch is blocked.
   Either run this once in Terminal:
       xattr -dr com.apple.quarantine /Applications/FLUX.app
   or try to open it, then go to System Settings > Privacy & Security
   and click "Open Anyway".

It opens in Chrome / Edge / Chromium / Brave as an app window if one is
installed, otherwise in Safari. Close the window to quit.
`

func packMac(t target, bin string) {
	b, err := os.ReadFile(bin)
	must(err)
	os.Remove(bin)
	plist := strings.NewReplacer("BUNDLE", bundle, "VERSION", appVersion).Replace(infoPlist)
	app := "FLUX.app/Contents/"
	files := []entry{
		{app + "Info.plist", []byte(plist), 0o644},
		{app + "MacOS/FLUX", b, 0o755},
		{app + "Resources/flux.icns", icns(), 0o644},
		{"README.txt", []byte(macReadme), 0o644},
	}
	out := filepath.Join(dist, "FLUX-"+appVersion+"-"+t.label+".zip")
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, d := range []string{"FLUX.app/", app, app + "MacOS/", app + "Resources/"} {
		h := &zip.FileHeader{Name: d, Method: zip.Store, Modified: time.Now()}
		h.SetMode(os.ModeDir | 0o755)
		_, err := zw.CreateHeader(h)
		must(err)
	}
	for _, e := range files {
		h := &zip.FileHeader{Name: e.name, Method: zip.Deflate, Modified: time.Now()}
		h.SetMode(os.FileMode(e.mode)) // unix permissions survive unzipping on macOS
		w, err := zw.CreateHeader(h)
		must(err)
		_, err = w.Write(e.data)
		must(err)
	}
	must(zw.Close())
	must(os.WriteFile(out, buf.Bytes(), 0o644))
	report(out)
}

// icns builds a macOS icon file from PNG-encoded entries (supported since 10.7).
func icns() []byte {
	var body bytes.Buffer
	for _, s := range []struct {
		typ  string
		size int
	}{{"ic07", 128}, {"ic08", 256}, {"ic09", 512}} {
		p := pngBytes(resize(icon512, s.size))
		body.WriteString(s.typ)
		binary.Write(&body, binary.BigEndian, uint32(8+len(p)))
		body.Write(p)
	}
	var out bytes.Buffer
	out.WriteString("icns")
	binary.Write(&out, binary.BigEndian, uint32(8+body.Len()))
	out.Write(body.Bytes())
	return out.Bytes()
}

/* -------------------------------------------------------------- helpers */

func winresVersion() version.Info {
	vi := version.Info{}
	vi.SetFileVersion(appVersion)
	vi.SetProductVersion(appVersion)
	vi.Set(0x0409, version.ProductName, appName)
	vi.Set(0x0409, version.FileDescription, appName+" - Frequency & Link Utility eXplorer")
	vi.Set(0x0409, version.OriginalFilename, "FLUX.exe")
	vi.Set(0x0409, version.ProductVersion, appVersion)
	vi.Set(0x0409, version.FileVersion, appVersion)
	return vi
}

func resize(src image.Image, n int) image.Image {
	if src.Bounds().Dx() == n {
		return src
	}
	dst := image.NewRGBA(image.Rect(0, 0, n, n))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	return dst
}

func pngBytes(img image.Image) []byte {
	var b bytes.Buffer
	must(png.Encode(&b, img))
	return b.Bytes()
}

func report(path string) {
	st, err := os.Stat(path)
	must(err)
	fmt.Printf("  -> %s (%.1f MB)\n", filepath.Base(path), float64(st.Size())/1e6)
}

func must(err error) {
	if err != nil {
		fail(err.Error())
	}
}

func fail(msg string) {
	fmt.Fprintln(os.Stderr, "build:", msg)
	os.Exit(1)
}
