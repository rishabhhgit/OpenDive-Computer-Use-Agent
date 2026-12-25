# Makes the screen of a test PC like that of many laptops: 1920 by 1080, with everything at 150 %.
Set-DisplayResolution -Width 1920 -Height 1080 -Force
Add-Type -Namespace OpenDive -Name Screen -MemberDefinition '[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint what, int steps, IntPtr none, uint save);'
[OpenDive.Screen]::SystemParametersInfo(0x9F, 2, [IntPtr]::Zero, 1); Start-Sleep 4
