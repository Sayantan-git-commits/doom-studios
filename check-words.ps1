# Prints the words Windows' own spelling checker does not know, one per line. Input: a UTF-8 file, one word per line.
param([Parameter(Mandatory=$true)][string]$List)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8
Add-Type -AssemblyName PresentationFramework
$box = New-Object System.Windows.Controls.TextBox
$box.AcceptsReturn = $true
$box.Language = [System.Windows.Markup.XmlLanguage]::GetLanguage('en-US')
$box.SpellCheck.IsEnabled = $true
$box.Text = [IO.File]::ReadAllText($List, $utf8)
$at = 0
while ($at -lt $box.Text.Length) {
    $at = $box.GetNextSpellingErrorCharacterIndex($at, 'Forward')
    if ($at -lt 0) { break }
    $start = $box.GetSpellingErrorStart($at)
    $length = [Math]::Max(1, $box.GetSpellingErrorLength($at))
    $box.Text.Substring($start, $length)
    $at = $start + $length
}
