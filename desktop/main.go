// F.L.U.X desktop launcher.
//
// One self-contained executable per platform. It carries the web app inside
// it (go:embed), serves it on 127.0.0.1 only, and opens it in an app-style
// window (Edge / Chrome / Chromium / Brave in --app mode) or, if none is
// found, in the default browser. Nothing is installed and nothing leaves the
// machine except the optional Google Fonts request.
package main

import (
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

// A fixed port keeps the browser origin the same between runs, so settings and
// presets saved in localStorage are still there next time.
const preferredPort = 47615

const heartbeatJS = `(function(){var u='/__flux/';function p(){fetch(u+'ping',{cache:'no-store'}).catch(function(){})}
p();setInterval(p,5000);addEventListener('pagehide',function(){try{navigator.sendBeacon(u+'bye')}catch(e){}});})();`

var (
	mu       sync.Mutex
	lastPing = time.Now()
	pinged   bool
	byeAt    time.Time
)

func main() {
	sub, err := fs.Sub(webFS, "web")
	if err != nil {
		fatal(err)
	}

	ln, url, already := listen()
	if already {
		// Another copy is running: just open a new window on it.
		openWindow(url, false)
		return
	}

	mux := http.NewServeMux()
	files := http.FileServer(http.FS(sub))
	mux.HandleFunc("/__flux/id", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "flux") })
	mux.HandleFunc("/__flux/hb.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, heartbeatJS)
	})
	mux.HandleFunc("/__flux/ping", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		lastPing, pinged, byeAt = time.Now(), true, time.Time{}
		mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/__flux/bye", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		byeAt = time.Now()
		mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			b, err := fs.ReadFile(sub, "index.html")
			if err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			html := strings.Replace(string(b), "</body>", `<script src="/__flux/hb.js"></script></body>`, 1)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(w, html)
			return
		}
		files.ServeHTTP(w, r)
	})

	srv := &http.Server{Handler: mux}
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			fatal(err)
		}
	}()

	fmt.Println("F.L.U.X running at", url, "(close the window to quit)")
	appWindow := openWindow(url, true)
	if appWindow != nil {
		// Dedicated app window: quit shortly after it closes (unless a page is
		// still pinging, e.g. the browser handed the window to another process).
		go func() {
			appWindow.Wait()
			mu.Lock()
			pinged, byeAt = true, time.Now()
			mu.Unlock()
		}()
	}
	watchdog()
}

// listen binds the preferred port, or detects that F.L.U.X is already on it,
// or falls back to any free port.
func listen() (net.Listener, string, bool) {
	addr := fmt.Sprintf("127.0.0.1:%d", preferredPort)
	if ln, err := net.Listen("tcp", addr); err == nil {
		return ln, "http://" + addr + "/", false
	}
	c := http.Client{Timeout: 2 * time.Second}
	if r, err := c.Get("http://" + addr + "/__flux/id"); err == nil {
		r.Body.Close()
		if r.StatusCode == 200 {
			return nil, "http://" + addr + "/", true
		}
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fatal(err)
	}
	return ln, "http://" + ln.Addr().String() + "/", false
}

// watchdog quits when the page has gone: closed (bye with no ping after it) or
// silent for a long time. Background tabs throttle timers, hence the long limit.
func watchdog() {
	start := time.Now()
	for range time.Tick(2 * time.Second) {
		mu.Lock()
		p, lp, bye := pinged, lastPing, byeAt
		mu.Unlock()
		switch {
		case !p && time.Since(start) > 3*time.Minute:
			os.Exit(0) // the window never loaded
		case p && !bye.IsZero() && time.Since(bye) > 8*time.Second:
			os.Exit(0) // page closed and no reload followed
		case p && time.Since(lp) > 4*time.Minute:
			os.Exit(0)
		}
	}
}

// openWindow tries a Chromium-family browser in --app mode with its own
// profile (a real app window that we can wait on), then the default browser.
func openWindow(url string, own bool) *exec.Cmd {
	if os.Getenv("FLUX_BROWSER") != "default" {
		for _, b := range chromiumCandidates() {
			args := []string{"--app=" + url, "--no-first-run", "--no-default-browser-check", "--window-size=1440,900"}
			if own {
				if dir, err := os.UserConfigDir(); err == nil {
					args = append(args, "--user-data-dir="+filepath.Join(dir, "FLUX", "window"))
				}
			}
			cmd := exec.Command(b, args...)
			if err := cmd.Start(); err == nil {
				return cmd
			}
		}
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		fmt.Println("Open this address in your browser:", url)
	}
	return nil
}

func chromiumCandidates() []string {
	var list []string
	add := func(p string) {
		if p == "" {
			return
		}
		if filepath.IsAbs(p) {
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				list = append(list, p)
			}
			return
		}
		if lp, err := exec.LookPath(p); err == nil {
			list = append(list, lp)
		}
	}
	switch runtime.GOOS {
	case "windows":
		for _, base := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
			if base == "" {
				continue
			}
			add(filepath.Join(base, `Microsoft\Edge\Application\msedge.exe`))
			add(filepath.Join(base, `Google\Chrome\Application\chrome.exe`))
			add(filepath.Join(base, `BraveSoftware\Brave-Browser\Application\brave.exe`))
		}
	case "darwin":
		for _, app := range []string{"Google Chrome.app/Contents/MacOS/Google Chrome", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
			"Chromium.app/Contents/MacOS/Chromium", "Brave Browser.app/Contents/MacOS/Brave Browser"} {
			add("/Applications/" + app)
			if h, err := os.UserHomeDir(); err == nil {
				add(filepath.Join(h, "Applications", app))
			}
		}
	default:
		for _, n := range []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"} {
			add(n)
		}
	}
	return list
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "F.L.U.X:", err)
	os.Exit(1)
}
