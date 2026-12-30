<#
.SYNOPSIS
    Gửi thông báo Telegram tự động cho các báo cáo sắp đến hạn / quá hạn.
    Dùng PowerShell gốc của Windows (không cần cài thêm Node.js hay Python).

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File telegram-reminder.ps1 -Test
    powershell -ExecutionPolicy Bypass -File telegram-reminder.ps1
#>
param(
    [switch]$Test
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $ScriptDir "telegram-config.json"
$LogPath = Join-Path $ScriptDir "telegram-reminder.log"

function Write-Log {
    param([string]$Message)
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] $Message"
    Write-Output $line
    Add-Content -Path $LogPath -Value $line -Encoding UTF8
}

function Escape-Html {
    param([string]$Text)
    if ($null -eq $Text) { return "" }
    return $Text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;")
}

function Send-TelegramMessage {
    param(
        [string]$BotToken,
        [string]$ChatId,
        [string]$HtmlText
    )

    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $url = "https://api.telegram.org/bot$($BotToken.Trim())/sendMessage"
    $payload = @{
        chat_id                  = $ChatId.Trim()
        text                     = $HtmlText
        parse_mode               = "HTML"
        disable_web_page_preview = $true
    } | ConvertTo-Json -Depth 4

    $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
    $response = Invoke-RestMethod -Uri $url -Method Post -ContentType "application/json; charset=utf-8" -Body $bodyBytes
    if (-not $response.ok) {
        throw "Telegram API trả về lỗi: $($response.description)"
    }
}

$CycleLabels = @{
    once       = "Một lần"
    daily      = "Hàng ngày"
    weekly     = "Hàng tuần"
    monthly    = "Hàng tháng"
    quarterly  = "Hàng quý"
    semiannual = "Nửa năm"
    yearly     = "Hàng năm"
}

try {
    if (-not (Test-Path $ConfigPath)) {
        throw "Không tìm thấy file cấu hình '$ConfigPath'. Hãy đổi tên 'telegram-config.example.json' thành 'telegram-config.json' và điền botToken, chatId."
    }

    $configRaw = Get-Content -Path $ConfigPath -Raw -Encoding UTF8
    $config = $configRaw | ConvertFrom-Json

    if ([string]::IsNullOrWhiteSpace($config.botToken) -or [string]::IsNullOrWhiteSpace($config.chatId)) {
        throw "Thiếu botToken hoặc chatId trong file telegram-config.json."
    }

    if ($Test) {
        Send-TelegramMessage -BotToken $config.botToken -ChatId $config.chatId -HtmlText "✅ <b>Kết nối thành công!</b>`nScript nhắc lịch tự động (Windows Task Scheduler) đã sẵn sàng gửi thông báo."
        Write-Log "TEST OK: Đã gửi tin nhắn thử thành công."
        exit 0
    }

    $daysBefore = 3
    if ($null -ne $config.daysBefore) {
        $daysBefore = [Math]::Max(0, [int]$config.daysBefore)
    }

    $includeOverdue = $true
    if ($null -ne $config.includeOverdue) {
        $includeOverdue = [bool]$config.includeOverdue
    }

    # Tìm file dữ liệu báo cáo JSON
    $configuredFile = if ([string]::IsNullOrWhiteSpace($config.reportsFile)) { "reports.json" } else { [string]$config.reportsFile }
    $reportsPath = if ([System.IO.Path]::IsPathRooted($configuredFile)) {
        $configuredFile
    } else {
        Join-Path $ScriptDir $configuredFile
    }

    if (-not (Test-Path $reportsPath)) {
        # Fallback: tìm file sao-luu-bao-cao-*.json mới nhất cùng thư mục
        $latestBackup = Get-ChildItem -Path $ScriptDir -Filter "sao-luu-bao-cao-*.json" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
        if ($latestBackup) {
            $reportsPath = $latestBackup.FullName
        } else {
            throw "Không tìm thấy file dữ liệu '$reportsPath'. Hãy vào web app → Dữ liệu Excel/CSV → Sao lưu JSON và lưu thành 'reports.json' trong thư mục này."
        }
    }

    $reportsRaw = Get-Content -Path $reportsPath -Raw -Encoding UTF8
    $reports = @($reportsRaw | ConvertFrom-Json)

    $today = (Get-Date).Date
    $overdue = @()
    $dueSoon = @()

    foreach ($item in $reports) {
        if ($null -eq $item -or $item.done -eq $true) { continue }
        if ([string]::IsNullOrWhiteSpace($item.deadline)) { continue }

        $deadlineDate = $null
        try {
            $deadlineDate = [datetime]::ParseExact($item.deadline, "yyyy-MM-dd", $null).Date
        } catch {
            continue
        }

        $diff = ($deadlineDate - $today).Days
        $entry = [PSCustomObject]@{
            Item = $item
            Diff = $diff
            Date = $deadlineDate
        }

        if ($diff -lt 0) {
            if ($includeOverdue) { $overdue += $entry }
        } elseif ($diff -le $daysBefore) {
            $dueSoon += $entry
        }
    }

    $overdue = $overdue | Sort-Object Diff
    $dueSoon = $dueSoon | Sort-Object Diff

    if ($overdue.Count -eq 0 -and $dueSoon.Count -eq 0) {
        Write-Log "OK: Không có báo cáo nào quá hạn hoặc sắp đến hạn trong $daysBefore ngày tới."
        exit 0
    }

    $lines = @(
        "🔔 <b>Nhắc lịch báo cáo buổi sáng ($($today.ToString('dd/MM/yyyy')))</b>",
        ""
    )

    if ($overdue.Count -gt 0) {
        $lines += "🚨 <b>Quá hạn ($($overdue.Count)):</b>"
        foreach ($e in $overdue) {
            $title = Escape-Html ([string]$e.Item.title)
            $cycleKey = [string]$e.Item.cycle
            $cycleLabel = if ($CycleLabels.ContainsKey($cycleKey)) { $CycleLabels[$cycleKey] } else { "Một lần" }
            $dateStr = $e.Date.ToString("dd/MM/yyyy")
            $daysAgo = [Math]::Abs($e.Diff)
            $lines += "• <b>$title</b> — Hạn $dateStr (Quá hạn $daysAgo ngày) [$cycleLabel]"
        }
        $lines += ""
    }

    if ($dueSoon.Count -gt 0) {
        $lines += "⏳ <b>Sắp đến hạn trong $daysBefore ngày ($($dueSoon.Count)):</b>"
        foreach ($e in $dueSoon) {
            $title = Escape-Html ([string]$e.Item.title)
            $cycleKey = [string]$e.Item.cycle
            $cycleLabel = if ($CycleLabels.ContainsKey($cycleKey)) { $CycleLabels[$cycleKey] } else { "Một lần" }
            $dateStr = $e.Date.ToString("dd/MM/yyyy")
            $when = if ($e.Diff -eq 0) { "Hạn hôm nay" } else { "Còn $($e.Diff) ngày" }
            $lines += "• <b>$title</b> — Hạn $dateStr ($when) [$cycleLabel]"
        }
        $lines += ""
    }

    $lines += "— <i>Gửi tự động từ Windows Task Scheduler</i>"
    $message = $lines -join "`n"

    Send-TelegramMessage -BotToken $config.botToken -ChatId $config.chatId -HtmlText $message
    Write-Log "OK: Đã gửi thông báo $($overdue.Count) quá hạn, $($dueSoon.Count) sắp đến hạn (nguồn: $(Split-Path -Leaf $reportsPath))."
}
catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    exit 1
}
