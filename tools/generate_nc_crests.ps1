# Generates the four Cyberpunk faction crests used by the 1 vs 1 menu art.
# deck_logo_nc_crew.png is supplied as a real asset; these match its 100x132 size.

Add-Type -AssemblyName System.Drawing

$crests = @(
    @{ File = 'deck_logo_nc_edgerunners.png'; Letters = 'ED'; Label = 'EDGERUNNERS'; Color = [System.Drawing.Color]::FromArgb(255, 204, 0) },
    @{ File = 'deck_logo_nc_corps.png';       Letters = 'CO'; Label = 'CORPORATIONS'; Color = [System.Drawing.Color]::FromArgb(67, 207, 204) },
    @{ File = 'deck_logo_nc_gangs.png';       Letters = 'NG'; Label = 'NIGHT CITY';   Color = [System.Drawing.Color]::FromArgb(255, 46, 99) },
    @{ File = 'deck_logo_nc_legends.png';     Letters = 'LB'; Label = 'BLACKWALL';    Color = [System.Drawing.Color]::FromArgb(176, 107, 255) }
)

$outDir = Join-Path $PSScriptRoot '..\img\icons'

foreach ($crest in $crests) {
    $bmp = New-Object System.Drawing.Bitmap 100, 132
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $pts = @(
        (New-Object System.Drawing.PointF 50, 3),
        (New-Object System.Drawing.PointF 93, 18),
        (New-Object System.Drawing.PointF 93, 72),
        (New-Object System.Drawing.PointF 50, 129),
        (New-Object System.Drawing.PointF 7, 72),
        (New-Object System.Drawing.PointF 7, 18)
    )

    $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF 50, 0),
        (New-Object System.Drawing.PointF 50, 132),
        [System.Drawing.Color]::FromArgb(255, 27, 34, 40),
        [System.Drawing.Color]::FromArgb(255, 7, 9, 13)
    )
    $g.FillPolygon($grad, $pts)

    $g.SetClip([System.Drawing.Drawing2D.GraphicsPath]::new())
    $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
    $clip.AddPolygon($pts)
    $g.SetClip($clip)

    $stripeColor = [System.Drawing.Color]::FromArgb(40, $crest.Color.R, $crest.Color.G, $crest.Color.B)
    $pen = New-Object System.Drawing.Pen $stripeColor, 2
    for ($x = -40; $x -lt 150; $x += 10) {
        $g.DrawLine($pen, $x, 132, $x + 70, 0)
    }

    $bar = New-Object System.Drawing.SolidBrush $crest.Color
    $g.FillRectangle($bar, 7, 8, 86, 5)
    $g.ResetClip()

    $borderColor = [System.Drawing.Color]::FromArgb(230, $crest.Color.R, $crest.Color.G, $crest.Color.B)
    $border = New-Object System.Drawing.Pen $borderColor, 3
    $g.DrawPolygon($border, $pts)

    $dark = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(150, 0, 0, 0))
    $heights = @(28, 44, 20, 52, 34, 46, 24, 40)
    $sx = 12
    foreach ($h in $heights) {
        $g.FillRectangle($dark, $sx, 108 - $h, 8, $h)
        $sx += 10
    }

    $glow = New-Object System.Drawing.SolidBrush $crest.Color
    $sx = 12
    foreach ($h in $heights) {
        $g.FillRectangle($glow, $sx + 2, 111 - $h, 2, 2)
        $g.FillRectangle($glow, $sx + 4, 117 - $h, 2, 2)
        $sx += 10
    }

    $fontBig = New-Object System.Drawing.Font -ArgumentList @('Arial', 34, [System.Drawing.FontStyle]::Bold)
    $labelFont = New-Object System.Drawing.Font -ArgumentList @('Arial', 8, [System.Drawing.FontStyle]::Bold)
    $center = New-Object System.Drawing.StringFormat
    $center.Alignment = [System.Drawing.StringAlignment]::Center
    $center.LineAlignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString($crest.Letters, $fontBig, $glow, (New-Object System.Drawing.RectangleF 4, 32, 92, 50), $center)
    $light = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 236, 245, 255))
    $g.DrawString($crest.Label, $labelFont, $light, (New-Object System.Drawing.RectangleF 4, 88, 92, 14), $center)
    $g.DrawString('NIGHT CITY', $labelFont, $glow, (New-Object System.Drawing.RectangleF 4, 102, 92, 14), $center)

    $path = Join-Path $outDir $crest.File
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Output "Generated $path"

    $g.Dispose(); $bmp.Dispose(); $grad.Dispose(); $pen.Dispose(); $border.Dispose()
    $bar.Dispose(); $dark.Dispose(); $glow.Dispose(); $light.Dispose()
    $fontBig.Dispose(); $labelFont.Dispose(); $clip.Dispose(); $center.Dispose()
}
