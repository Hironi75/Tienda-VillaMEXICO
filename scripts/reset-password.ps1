#Requires -Version 7.0
$ErrorActionPreference = 'Stop'

$projectUrl = [uri](Read-Host 'Project URL de Supabase (https://REFERENCIA.supabase.co)')
if (-not $projectUrl.IsAbsoluteUri -or $projectUrl.Scheme -ne 'https' -or
    $projectUrl.Host -notmatch '^[a-z0-9]+\.supabase\.co$' -or -not $projectUrl.IsDefaultPort -or
    $projectUrl.UserInfo -or $projectUrl.PathAndQuery -ne '/' -or $projectUrl.Fragment) {
    throw 'Escribe la URL HTTPS del proyecto tal como aparece en Connect.'
}

$userId = [guid]::Parse((Read-Host 'UID del usuario (Authentication > Users)'))
$serviceKey = Read-Host 'Clave legacy service_role del proyecto' -AsSecureString
$newPassword = Read-Host 'Nueva contraseña' -AsSecureString
$confirmation = Read-Host 'Confirma la nueva contraseña' -AsSecureString

if ($newPassword.Length -lt 8) { throw 'Escribe al menos 8 caracteres.' }

try {
    $keyValue = ConvertFrom-SecureString $serviceKey -AsPlainText
    $passwordValue = ConvertFrom-SecureString $newPassword -AsPlainText
    $confirmationValue = ConvertFrom-SecureString $confirmation -AsPlainText

    if ($passwordValue -cne $confirmationValue) { throw 'Las contraseñas deben coincidir.' }

    $request = @{
        Uri = [uri]::new($projectUrl, "/auth/v1/admin/users/$userId")
        Method = 'Put'
        Headers = @{ apikey = $keyValue; Authorization = "Bearer $keyValue" }
        ContentType = 'application/json; charset=utf-8'
        Body = ConvertTo-Json -Compress -InputObject @{ password = $passwordValue }
        MaximumRedirection = 0
    }
    Invoke-RestMethod @request | Out-Null
    Write-Host 'Contraseña restablecida. Ya puedes iniciar sesión con la nueva contraseña.'
}
finally {
    Remove-Variable keyValue,passwordValue,confirmationValue,request -ErrorAction SilentlyContinue
    $serviceKey.Dispose()
    $newPassword.Dispose()
    $confirmation.Dispose()
}
