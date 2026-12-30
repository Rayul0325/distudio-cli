// What Node alone cannot do on Windows: reach the Credential Manager, where the key of the connection is, and see and say
// who may open a folder. helper.mjs compiles this once with the C# compiler that is part of every Windows (.NET Framework
// 4) and talks to it over standard input and output: the secret stands in no argument and no file.
//   helper put <name>    reads the secret from standard input
//   helper get <name>    writes it to standard output
//   helper drop <name>
//   helper make <folder>  makes it, if it is not there, open to this person and the system only
//   helper mine <folder>  can nobody but this person, the system and administrators open it?
// Ends with 0, with 3 when there is no such item, with 4 when others can open the folder, or with 1 and the number of the error of Windows on standard error.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

static class Vault {
  const int Generic = 1, ThisComputer = 2, NotThere = 1168, MostBytes = 2560;

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Credential {
    public int Flags, Type; public string TargetName, Comment; public long LastWritten; public int BlobSize; public IntPtr Blob;
    public int Persist, AttributeCount; public IntPtr Attributes; public string TargetAlias, UserName;
  }
  [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWrite(ref Credential c, int flags);
  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredRead(string name, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDelete(string name, int type, int flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr c);

  static int Failed() {
    int n = Marshal.GetLastWin32Error();
    if (n == NotThere) return 3;
    Console.Error.Write(n); return 1;
  }
  static int Put(string name) {
    byte[] secret;
    using (var all = new MemoryStream()) { Console.OpenStandardInput().CopyTo(all); secret = all.ToArray(); }
    if (secret.Length == 0 || secret.Length > MostBytes) { Console.Error.Write("size"); return 1; }
    IntPtr at = Marshal.AllocHGlobal(secret.Length);
    try {
      Marshal.Copy(secret, 0, at, secret.Length);
      var c = new Credential { Type = Generic, TargetName = name, UserName = "distudio", Persist = ThisComputer, Blob = at, BlobSize = secret.Length };
      return CredWrite(ref c, 0) ? 0 : Failed();
    } finally { Marshal.FreeHGlobal(at); }
  }
  static int Get(string name) {
    IntPtr at;
    if (!CredRead(name, Generic, 0, out at)) return Failed();
    try {
      var c = (Credential)Marshal.PtrToStructure(at, typeof(Credential));
      var secret = new byte[c.BlobSize];
      if (c.BlobSize > 0) Marshal.Copy(c.Blob, secret, 0, c.BlobSize);
      Console.OpenStandardOutput().Write(secret, 0, secret.Length); return 0;
    } finally { CredFree(at); }
  }
  static readonly SecurityIdentifier Me = WindowsIdentity.GetCurrent().User, Computer = new SecurityIdentifier("S-1-5-18"), Administrators = new SecurityIdentifier("S-1-5-32-544");
  /// The rights are part of making it: there is no moment in which it is open.
  static int Make(string path) {
    var rights = new DirectorySecurity(); rights.SetAccessRuleProtection(true, false); rights.SetOwner(Me);
    foreach (var who in new[] { Me, Computer }) rights.AddAccessRule(new FileSystemAccessRule(who, FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
    Directory.CreateDirectory(path, rights); return 0;
  }
  static bool Ours(IdentityReference who) { return who.Equals(Me) || who.Equals(Computer) || who.Equals(Administrators); }
  static int Mine(string path) {
    var rights = Directory.GetAccessControl(path, AccessControlSections.Owner | AccessControlSections.Access);
    if (!Ours(rights.GetOwner(typeof(SecurityIdentifier)))) return 4;
    // S-1-3-0 and S-1-3-4 stand for whoever makes or owns something in it.
    foreach (FileSystemAccessRule r in rights.GetAccessRules(true, true, typeof(SecurityIdentifier)))
      if (r.AccessControlType == AccessControlType.Allow && !Ours(r.IdentityReference) && r.IdentityReference.Value != "S-1-3-0" && r.IdentityReference.Value != "S-1-3-4") return 4;
    return 0;
  }
  static int Main(string[] args) {
    if (args.Length != 2) return 2;
    try { switch (args[0]) {
      case "put": return Put(args[1]);
      case "get": return Get(args[1]);
      case "drop": return CredDelete(args[1], Generic, 0) ? 0 : Failed();
      case "make": return Make(args[1]);
      case "mine": return Mine(args[1]);
      default: return 2;
    } } catch (Exception e) { Console.Error.Write(e.GetType().Name); return 1; }
  }
}
