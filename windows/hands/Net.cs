using System;
using System.Runtime.InteropServices;

namespace OpenDive {
  static class Net {
    [ComImport, Guid("DCB00008-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ICost { void GetCost(out uint cost, IntPtr to); }
    [ComImport, Guid("DCB00C01-570F-4A9B-8D69-199FDBA5723B")] class Manager { }
    /// Whether the connection has a limit or costs by use, such as the hotspot of a phone.
    public static bool Limited() {
      // Fixed, by use, over the limit, roaming, or close to the limit.
      try { ((ICost)new Manager()).GetCost(out var cost, IntPtr.Zero); return (cost & 0xD0006) != 0; } catch (Exception e) when (e is COMException || e is InvalidCastException) { return false; }
    }
  }
}
