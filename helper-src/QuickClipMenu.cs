// QuickClip Alt+right-click menu helper (Windows, .NET Framework 4.x WinForms).
// Started by the hidden QuickClip CEP panel with one argument: a per-session exchange folder under %APPDATA%\QuickClip.
// What it does:
//  - Registers a low-level mouse hook (WH_MOUSE_LL = 14). Every mouse event is passed on unchanged, except a right-button
//    press/release pair made while Alt is held, Premiere Pro is the foreground app and the panel reports "ready";
//    that pair is swallowed and the QuickClip menu is shown instead.
//  - Reads the state of the Alt and Esc keys with GetAsyncKeyState. There is no keyboard hook and no key logging.
//  - Communicates only through three small files in the exchange folder: heartbeat.txt (read), helper-status.txt and
//    request.json (written). No network access, no registry access, no other files.
//  - Exits on its own about 10 seconds after the panel's heartbeat stops (i.e. when Premiere Pro closes).
using System;
using System.IO;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using System.Text;
public class QuickClipMenu : Form {
 const int DOWN=0x204, UP=0x205;
 delegate IntPtr HookProc(int code,IntPtr message,IntPtr data);
 [StructLayout(LayoutKind.Sequential)] struct Mouse {public Point point; public uint data,flags,time;public IntPtr extra;}
 [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id,HookProc proc,IntPtr module,uint thread);
 [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
 [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook,int code,IntPtr msg,IntPtr data);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
 readonly string folder; readonly ContextMenuStrip menu;
 readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
 HookProc callback;IntPtr hook,previous;bool caught,ready,pending;long lastAlive,lastCheck,pendingSince;Point clickPoint;
 public static long Millis(){return (DateTime.UtcNow.Ticks-621355968000000000L)/10000;}
 public static bool ShouldOpen(int code,int msg,bool alt,bool premiere,bool available,bool injected){return code>=0&&msg==DOWN&&alt&&premiere&&available&&!injected;}
 public static bool IsOutsidePress(int message,Rectangle bounds,Point point){return (message==0x201||message==0x204||message==0x207||message==0x20B)&&!bounds.Contains(point);}
 public void ShowPreview(Point point){previous=GetForegroundWindow();clickPoint=point;OpenMenu();}
 public static string Command(string value){return value=="clip"||value=="current"||value=="first"||value=="settings"?value:null;}
 public static ContextMenuStrip MakeMenu(Action<string> send){
  var menu=new ContextMenuStrip();
  menu.Font=new Font("Malgun Gothic",10);menu.ShowImageMargin=false;menu.AutoClose=true;
  menu.Items.Add("선택 클립 각각 내보내기",null,delegate{menu.Close(ToolStripDropDownCloseReason.ItemClicked);send("clip");});
  menu.Items.Add("현재 장면 캡처 (PNG)",null,delegate{menu.Close(ToolStripDropDownCloseReason.ItemClicked);send("current");});
  menu.Items.Add("선택 클립 첫 프레임 캡처 (PNG)",null,delegate{menu.Close(ToolStripDropDownCloseReason.ItemClicked);send("first");});
  menu.Items.Add(new ToolStripSeparator());
  menu.Items.Add("QuickClip 설정 열기",null,delegate{menu.Close(ToolStripDropDownCloseReason.ItemClicked);send("settings");});
  menu.Items.Add("닫기",null,delegate{menu.Close();});
  return menu;
 }
 public QuickClipMenu(string dir){
  folder=dir;FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;Opacity=0;Size=new Size(1,1);StartPosition=FormStartPosition.Manual;
  menu=MakeMenu(Send);
  menu.Closed+=delegate(object sender,ToolStripDropDownClosedEventArgs e){
   var fg=GetForegroundWindow();bool restore=(e.CloseReason==ToolStripDropDownCloseReason.ItemClicked||e.CloseReason==ToolStripDropDownCloseReason.Keyboard)&&(fg==Handle||fg==menu.Handle);
   Hide();if(restore&&previous!=IntPtr.Zero)SetForegroundWindow(previous);
  };
  var unused=Handle;lastAlive=Millis();callback=MouseHook;
  hook=SetWindowsHookEx(14/*WH_MOUSE_LL*/,callback,GetModuleHandle(null),0);
  if(hook==IntPtr.Zero)throw new InvalidOperationException("Mouse hook could not be registered.");
  File.WriteAllText(Path.Combine(folder,"helper-status.txt"),"ready|"+Millis());
  timer.Interval=50;timer.Tick+=delegate{if(menu.Visible){var fg=GetForegroundWindow();if((GetAsyncKeyState(0x1B)&0x8000)!=0)menu.Close(ToolStripDropDownCloseReason.Keyboard);else if(fg!=Handle&&fg!=menu.Handle&&fg!=previous)menu.Close(ToolStripDropDownCloseReason.AppFocusChange);}if(Millis()-lastCheck>=250){lastCheck=Millis();RefreshHeartbeat();}if(pending&&(GetAsyncKeyState(0x12)&0x8000)==0){pending=false;if(Millis()-pendingSince<3000&&GetForegroundWindow()==previous)OpenMenu();}};timer.Start();RefreshHeartbeat();
 }
 void RefreshHeartbeat(){
  ready=false;
  try{var text=File.ReadAllText(Path.Combine(folder,"heartbeat.txt")).Split('|');long value;
   if(text.Length==2&&long.TryParse(text[0],out value)&&Math.Abs(Millis()-value)<5000){lastAlive=Millis();ready=text[1]=="ready";}
  }catch{}
  if(Millis()-lastAlive>10000)Application.ExitThread();
  else try{File.WriteAllText(Path.Combine(folder,"helper-status.txt"),"ready|"+Millis());}catch{}
 }
 bool Premiere(IntPtr window){try{uint pid;GetWindowThreadProcessId(window,out pid);using(var p=Process.GetProcessById((int)pid)){return String.Equals(p.ProcessName,"Adobe Premiere Pro",StringComparison.OrdinalIgnoreCase);}}catch{return false;}}
 IntPtr MouseHook(int code,IntPtr msg,IntPtr data){
  if(code<0)return CallNextHookEx(hook,code,msg,data);
  int m=msg.ToInt32();
  if(menu.Visible&&IsOutsidePress(m,menu.Bounds,((Mouse)Marshal.PtrToStructure(data,typeof(Mouse))).point)){
   BeginInvoke((Action)delegate{if(menu.Visible)menu.Close(ToolStripDropDownCloseReason.AppClicked);});
   return CallNextHookEx(hook,code,msg,data);
  }
  if(caught&&m==UP){caught=false;pending=true;pendingSince=Millis();return (IntPtr)1;}
  if(m==DOWN&&(GetAsyncKeyState(0x12)&0x8000)!=0&&ready){
   var mouse=(Mouse)Marshal.PtrToStructure(data,typeof(Mouse));var window=GetForegroundWindow();
   if(ShouldOpen(code,m,true,Premiere(window),ready,(mouse.flags&1)!=0)){
    previous=window;clickPoint=mouse.point;caught=true;return (IntPtr)1;
   }
  }
  return CallNextHookEx(hook,code,msg,data);
 }
 void OpenMenu(){if(!ready)return;Location=clickPoint;Show();SetForegroundWindow(Handle);menu.Show(this,new Point(0,0));}
 void Send(string command){
  if(Command(command)==null)return;
  try{
   RefreshHeartbeat();if(!ready)return;
   string pending=Path.Combine(folder,"request.json");if(File.Exists(pending))return;
   string temp=Path.Combine(folder,"request-"+Guid.NewGuid().ToString("N")+".tmp");
   File.WriteAllText(temp,"{\"command\":\""+command+"\",\"issuedAt\":"+Millis()+"}",new UTF8Encoding(false));
   File.Move(temp,pending);
  }catch(Exception e){try{File.WriteAllText(Path.Combine(folder,"helper-status.txt"),"error: "+e.Message);}catch{}}
 }
 protected override void Dispose(bool disposing){if(hook!=IntPtr.Zero){UnhookWindowsHookEx(hook);hook=IntPtr.Zero;}if(disposing){timer.Dispose();menu.Dispose();}base.Dispose(disposing);}
 static void Check(bool value){if(!value)throw new Exception("Self test failed");}
 [STAThread] public static int Main(string[] args){
  if(args.Length==1&&args[0]=="--self-test"){
   Check(ShouldOpen(0,DOWN,true,true,true,false));Check(!ShouldOpen(-1,DOWN,true,true,true,false));
   Check(!ShouldOpen(0,DOWN,false,true,true,false));Check(!ShouldOpen(0,DOWN,true,false,true,false));
   Check(!ShouldOpen(0,DOWN,true,true,false,false));Check(!ShouldOpen(0,DOWN,true,true,true,true));
   Check(!ShouldOpen(0,UP,true,true,true,false));
   var bounds=new Rectangle(10,10,100,100);Check(IsOutsidePress(0x201,bounds,new Point(1,1)));Check(IsOutsidePress(0x204,bounds,new Point(111,20)));Check(IsOutsidePress(0x207,bounds,new Point(20,111)));Check(!IsOutsidePress(0x201,bounds,new Point(50,50)));Check(!IsOutsidePress(0x200,bounds,new Point(1,1)));Check(Command("current")=="current"&&Command("clip")=="clip"&&Command("first")=="first"&&Command("settings")=="settings"&&Command("eval")==null);return 0;
  }
  if(args.Length!=1||!Directory.Exists(args[0]))return 2;
  string dir=Path.GetFullPath(args[0]);bool created;
  string hash;using(var sha=System.Security.Cryptography.SHA256.Create()){hash=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(dir.ToLowerInvariant()))).Replace("-","");}
  using(var mutex=new Mutex(true,"Local\\QuickClipMenu_"+hash,out created)){
   if(!created)return 0;
   try{Application.EnableVisualStyles();using(var app=new QuickClipMenu(dir)){Application.Run();}return 0;}
   catch(Exception e){try{File.WriteAllText(Path.Combine(dir,"helper-status.txt"),"error: "+e.Message);}catch{}return 1;}
  }
 }
}