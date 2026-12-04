# serial-relay.ps1 PORT BAUD - the console's serial port on Windows, through .NET.
# Copies the port to stdout and stdin to the port, byte for byte. Node's serialport
# stops receiving after the board resets (a break on the line): the board still
# gets and answers each line, but the reply never reaches Node (2026-12-02, Pico 2
# with the Debug Probe; .NET on the same port reads it in milliseconds).
# stderr: "OPEN" once the port is open, or "ERROR <message>" and exit 1.
param([Parameter(Mandatory)][string]$Port, [int]$Baud = 115200)

try {
  $sp = New-Object System.IO.Ports.SerialPort $Port, $Baud, ([System.IO.Ports.Parity]::None), 8, ([System.IO.Ports.StopBits]::One)
  $sp.Handshake = [System.IO.Ports.Handshake]::None
  $sp.DtrEnable = $true          # the Debug Probe passes the board's output only while DTR is on
  $sp.Open()
  # the probe applies the line settings just after the open: bytes then can be corrupt
  Start-Sleep -Milliseconds 250
  $sp.DiscardInBuffer()
} catch {
  [Console]::Error.WriteLine("ERROR " + $_.Exception.Message)
  exit 1
}

$com = $sp.BaseStream
$in = [Console]::OpenStandardInput()
$out = [Console]::OpenStandardOutput()
$rb = New-Object byte[] 4096
$ib = New-Object byte[] 4096
[Console]::Error.WriteLine('OPEN')

try {
  $rt = $com.ReadAsync($rb, 0, $rb.Length)
  $it = $in.ReadAsync($ib, 0, $ib.Length)
  while ($true) {
    $which = [System.Threading.Tasks.Task]::WaitAny([System.Threading.Tasks.Task[]]@($rt, $it))
    if ($which -eq 0) {
      $n = $rt.Result
      if ($n -le 0) { break }
      $out.Write($rb, 0, $n); $out.Flush()
      $rt = $com.ReadAsync($rb, 0, $rb.Length)
    } else {
      $n = $it.Result
      if ($n -le 0) { break }    # stdin closed: the extension is done with the port
      $com.Write($ib, 0, $n)
      $it = $in.ReadAsync($ib, 0, $ib.Length)
    }
  }
} catch {
  $e = $_.Exception
  while ($e.InnerException) { $e = $e.InnerException }
  [Console]::Error.WriteLine("ERROR " + $e.Message)
} finally {
  try { $sp.Close() } catch { }
}
