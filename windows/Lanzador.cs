// Lanzador de BeAModel para Windows: arranca el servidor sin ventana y abre el panel como una app.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

static class Lanzador {
    const string Url = "http://127.0.0.1:8770";
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BeAModel", "data");
    static readonly string Server = Path.Combine(Dir, "BeAModelServidor.exe");

    [STAThread]
    static int Main(string[] a) {
        string op = a.Length > 0 ? a[0] : "";
        if (op == "--salir") { Stop(); return 0; }
        if (op == "--carpeta") return Folder(a.Length > 1 ? a[1] : "");
        Directory.CreateDirectory(Data);
        string keys = Path.Combine(Data, "claves.env");
        if (!File.Exists(keys)) File.Copy(Path.Combine(Dir, "claves.env.example"), keys);
        if (op == "--claves") { Process.Start("notepad.exe", "\"" + keys + "\""); return 0; }
        if (!Alive()) {
            Start();
            for (int i = 0; i < 80 && !Alive(); i++) Thread.Sleep(500);
            if (!Alive()) {
                if (op != "--fondo") MessageBox.Show("BeAModel no ha podido arrancar. El motivo está en:\n" + Path.Combine(Data, "registro.txt"), "BeAModel", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
        }
        if (op != "--fondo") Open();
        return 0;
    }

    static bool Alive() {
        try {
            var r = (HttpWebRequest)WebRequest.Create(Url + "/api/health"); r.Timeout = 1500; r.Proxy = null;
            using (var x = r.GetResponse()) using (var s = new StreamReader(x.GetResponseStream())) return s.ReadToEnd().Contains("\"beamodel\"");
        } catch (WebException) { return false; }
    }

    static void Start() {
        var p = new ProcessStartInfo(Server, "app\\server\\dist\\main.mjs") { WorkingDirectory = Dir, UseShellExecute = false, CreateNoWindow = true };
        p.EnvironmentVariables["NODE_ENV"] = "production";
        p.EnvironmentVariables["NODE_NO_WARNINGS"] = "1";
        p.EnvironmentVariables["HOST"] = "127.0.0.1";
        p.EnvironmentVariables["PORT"] = "8770";
        p.EnvironmentVariables["DATA_DIR"] = Data;
        p.EnvironmentVariables["WEB_DIR"] = Path.Combine(Dir, "app\\web\\dist");
        p.EnvironmentVariables["SAVE_FOLDER"] = "1";
        p.EnvironmentVariables["FFMPEG_PATH"] = Path.Combine(Dir, "ffmpeg.exe");
        p.EnvironmentVariables["LOG_FILE"] = Path.Combine(Data, "registro.txt");
        p.EnvironmentVariables.Remove("NODE_OPTIONS");
        Process.Start(p);
    }

    // Ventana para elegir carpeta, por delante del panel. Escribe la ruta elegida, o nada si se cancela.
    static int Folder(string now) {
        Application.EnableVisualStyles();
        using (var top = new Form { TopMost = true, ShowInTaskbar = false }) using (var d = new FolderBrowserDialog { Description = "Elige d\u00f3nde guardar las fotos de BeAModel", ShowNewFolderButton = true, SelectedPath = now }) {
            if (d.ShowDialog(top) != DialogResult.OK) return 0;
            byte[] b = new System.Text.UTF8Encoding(false).GetBytes(d.SelectedPath);
            using (var o = Console.OpenStandardOutput()) o.Write(b, 0, b.Length);
        }
        return 0;
    }

    static void Open() {
        string url = Url + "/", code = Path.Combine(Data, "codigo-inicial.txt");
        if (File.Exists(code)) url += "#codigo=" + File.ReadAllText(code).Trim();
        foreach (var root in new[] { "ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA" }) foreach (var exe in new[] { "Microsoft\\Edge\\Application\\msedge.exe", "Google\\Chrome\\Application\\chrome.exe" }) {
            string b = Environment.GetEnvironmentVariable(root); if (string.IsNullOrEmpty(b)) continue;
            string f = Path.Combine(b, exe); if (File.Exists(f)) { Process.Start(new ProcessStartInfo(f, "--app=" + url) { UseShellExecute = false }); return; }
        }
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }

    // Solo cierra el servidor de esta instalación, con los procesos que haya abierto.
    static void Stop() {
        foreach (var p in Process.GetProcessesByName("BeAModelServidor")) try {
            if (!string.Equals(p.MainModule.FileName, Server, StringComparison.OrdinalIgnoreCase)) continue;
            Process.Start(new ProcessStartInfo("taskkill.exe", "/F /T /PID " + p.Id) { UseShellExecute = false, CreateNoWindow = true }).WaitForExit(8000);
            p.WaitForExit(5000);
        } catch (Exception) { }
    }
}
