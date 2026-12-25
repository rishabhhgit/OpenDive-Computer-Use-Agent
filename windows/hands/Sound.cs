using System;
using System.Runtime.InteropServices;

namespace OpenDive {
  /// Makes this PC louder, quieter or silent.
  static class Sound {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevices { [PreserveSig] int All(int flow, int state, out IntPtr list); [PreserveSig] int Usual(int flow, int role, out IDevice device); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { [PreserveSig] int Activate(ref Guid what, int how, IntPtr more, [MarshalAs(UnmanagedType.IUnknown)] out object it); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolume {
      [PreserveSig] int Listen(IntPtr who); [PreserveSig] int Leave(IntPtr who); [PreserveSig] int Channels(out int n);
      [PreserveSig] int SetDecibels(float v, ref Guid who); [PreserveSig] int Set(float v, ref Guid who); [PreserveSig] int GetDecibels(out float v); [PreserveSig] int Get(out float v);
      [PreserveSig] int SetChannelDecibels(int n, float v, ref Guid who); [PreserveSig] int SetChannel(int n, float v, ref Guid who); [PreserveSig] int GetChannelDecibels(int n, out float v); [PreserveSig] int GetChannel(int n, out float v);
      [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool on, ref Guid who); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool on);
    }
    /// `to`: a level from 0 to 1. `by`: a step. `mute`: silent, or not any more.
    public static void Change(double? to, double by, bool? mute) {
      const string none = "This PC has no speaker to change.";
      var id = typeof(IVolume).GUID; var me = Guid.Empty;
      if (((IDevices)new Devices()).Usual(0, 1, out var device) != 0 || device == null || device.Activate(ref id, 23, IntPtr.Zero, out var it) != 0) throw new Failure(none);
      var v = (IVolume)it;
      if (mute != null) { if (v.SetMute(mute.Value, ref me) < 0) throw new Failure("The sound could not be switched off or on."); return; }
      if (v.Get(out var now) != 0) throw new Failure(none);
      if (v.Set((float)Math.Max(0, Math.Min(1, to ?? now + by)), ref me) < 0) throw new Failure("The volume could not be changed.");
      // Louder also means that it can be heard again.
      if (by > 0 || to > 0) v.SetMute(false, ref me);
    }
  }
}
