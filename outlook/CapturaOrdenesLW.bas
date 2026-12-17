Attribute VB_Name = "CapturaOrdenesLW"
'===============================================================================
' PROYECTO: ADREMATASA INTERNO (ordenes de Lamb Weston desde Outlook)
' PC:       Atencion al Cliente (Litzy / Ivonne)  -  Outlook > Alt+F11 > Archivo > Importar
' Version:  2026-12-17a
'-------------------------------------------------------------------------------
' Manda el correo de LW seleccionado (asunto, cuerpo y PDFs) a la Cloud
' Function recibirCorreoLW de appadrematasainterno. Ella saca, por caja:
' remolque, orden, fecha y hora de cita, folio, y de la FACTURA el VENDIDO A,
' y lo guarda en ordenes_lw. Demoras LW lo une con Pendientes/Terminados por
' REMOLQUE + FECHA DE CITA.
' Igual que McCain: esta PC NO guarda contrasena de Firebase; usa un codigo
' propio (LW_TOKEN) que Ivan da de alta o revoca en Firestore
' (config_macros/ordenesLW > tokens).
'
'  - Boton: EnviarSeleccionLW (barra de acceso rapido = Alt+1, Alt+2...).
'  - ProbarConexionLW: revisa que el codigo y el internet funcionen.
'  - Bien = categoria "LW orden"; si fallo = "LW-ERROR" (reintentar con el boton).
' Bitacora de errores: %APPDATA%\OrdenesLW.log
'===============================================================================
Option Explicit

Public Const LW_URL As String = "https://us-central1-appadrematasainterno.cloudfunctions.net/recibirCorreoLW"
Public Const LW_TOKEN As String = "PEGA_AQUI_EL_CODIGO_DE_ESTA_PC"
Public Const LW_CATEGORIA As String = "LW orden"
Public Const LW_CATEGORIA_ERROR As String = "LW-ERROR"
Private Const MAX_BYTES As Long = 6000000
Private Const MAX_CUERPO As Long = 100000

' ------------------------------------------------------------------- boton ---
Public Sub EnviarSeleccionLW()
    Dim it As Object, n As Long, resumen As String
    On Error Resume Next
    For Each it In Application.ActiveExplorer.Selection
        If TypeOf it Is Outlook.MailItem Then
            n = n + 1
            resumen = resumen & EnviarCorreoLW(it) & vbCrLf & vbCrLf
        End If
    Next it
    On Error GoTo 0
    If n = 0 Then
        MsgBox "Selecciona primero el correo de LW.", vbExclamation, "Ordenes LW"
    Else
        MsgBox resumen, vbInformation, "Ordenes LW"
    End If
End Sub

Public Sub ProbarConexionLW()
    On Error GoTo EH
    Dim http As Object, r As String
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.SetTimeouts 10000, 10000, 30000, 30000
    http.Open "POST", LW_URL, False
    http.SetRequestHeader "Content-Type", "application/json"
    http.SetRequestHeader "X-Alanis-Token", LW_TOKEN
    http.Send "{""prueba"":true}"
    r = http.ResponseText
    If http.Status = 200 And InStr(r, """prueba"":true") > 0 Then
        MsgBox "Conexion correcta." & vbCrLf & "Esta PC esta registrada como: " & JVal(r, "usuario"), vbInformation, "Ordenes LW"
    Else
        MsgBox "No funciona (" & http.Status & "): " & JVal(r, "error"), vbExclamation, "Ordenes LW"
    End If
    Exit Sub
EH:
    MsgBox "Sin conexion: " & Err.Description, vbExclamation, "Ordenes LW"
End Sub

' --------------------------------------------------------- envio de 1 correo ---
Public Function EnviarCorreoLW(ByVal m As Outlook.MailItem) As String
    On Error GoTo EH
    Dim cuerpo As String, json As String
    cuerpo = m.Body
    If Len(cuerpo) > MAX_CUERPO Then cuerpo = Left$(cuerpo, MAX_CUERPO)
    json = "{" & JPar("asunto", m.Subject) & "," & _
           JPar("cuerpo", cuerpo) & "," & _
           JPar("remitente", RemitenteSMTP(m)) & "," & _
           JPar("recibidoUtc", IsoUtc(m.ReceivedTime)) & "," & _
           """adjuntos"":[" & AdjuntosJSON(m) & "]}"

    Dim http As Object, r As String
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.SetTimeouts 10000, 10000, 60000, 120000
    http.Open "POST", LW_URL, False
    http.SetRequestHeader "Content-Type", "application/json"
    http.SetRequestHeader "X-Alanis-Token", LW_TOKEN
    http.Send json
    r = http.ResponseText

    If http.Status = 200 And InStr(r, """ok"":true") > 0 Then
        If InStr(r, """ignorado"":true") > 0 Then
            EnviarCorreoLW = "No encontre renglones ""Caja ... LA O.C ES ..."" (no se guardo nada):" & vbCrLf & m.Subject
            Exit Function
        End If
        Marcar m, LW_CATEGORIA
        EnviarCorreoLW = "Guardado en ADREMATASA:" & vbCrLf & Replace(JVal(r, "resumen"), "\n", vbCrLf)
    Else
        Marcar m, LW_CATEGORIA_ERROR
        EnviarCorreoLW = "NO se pudo guardar (" & http.Status & "): " & JVal(r, "error") & vbCrLf & m.Subject
        Registrar "HTTP " & http.Status & " | " & m.Subject & " | " & Left$(r, 300)
    End If
    Exit Function
EH:
    Marcar m, LW_CATEGORIA_ERROR
    EnviarCorreoLW = "NO se pudo guardar: " & Err.Description & vbCrLf & m.Subject
    Registrar Err.Number & " - " & Err.Description & " | " & m.Subject
End Function

' ---------------------------------------------------------------- adjuntos ---
' Solo PDFs de hasta ~6 MB (OC, factura, carta); las imagenes no se mandan.
Private Function AdjuntosJSON(ByVal m As Outlook.MailItem) As String
    On Error Resume Next
    Dim att As Outlook.Attachment, ruta As String, b64 As String, r As String, k As Long
    For Each att In m.Attachments
        If att.Type = olByValue Then
            If LCase$(Right$(att.FileName, 4)) = ".pdf" And att.Size <= MAX_BYTES Then
                k = k + 1
                ruta = Environ$("TEMP") & "\adr_lw_" & Format$(Now, "hhnnss") & "_" & k & ".pdf"
                att.SaveAsFile ruta
                b64 = ArchivoBase64(ruta)
                Kill ruta
                If b64 <> "" Then
                    If r <> "" Then r = r & ","
                    r = r & "{" & JPar("nombre", att.FileName) & ",""base64"":""" & b64 & """}"
                End If
            End If
        End If
    Next att
    AdjuntosJSON = r
End Function

Private Function ArchivoBase64(ByVal ruta As String) As String
    On Error GoTo EH
    Dim st As Object, bytes() As Byte, xml As Object, el As Object
    Set st = CreateObject("ADODB.Stream")
    st.Type = 1
    st.Open
    st.LoadFromFile ruta
    bytes = st.Read
    st.Close
    Set xml = CreateObject("MSXML2.DOMDocument")
    Set el = xml.createElement("b64")
    el.DataType = "bin.base64"
    el.nodeTypedValue = bytes
    ArchivoBase64 = Replace(Replace(el.Text, vbLf, ""), vbCr, "")
    Exit Function
EH:
    ArchivoBase64 = ""
End Function

' ------------------------------------------------------------- auxiliares ---
Private Sub Marcar(ByVal m As Outlook.MailItem, ByVal categoria As String)
    On Error Resume Next
    m.Categories = categoria
    m.Save
End Sub

Private Function RemitenteSMTP(ByVal m As Outlook.MailItem) As String
    On Error Resume Next
    Dim a As String
    If m.SenderEmailType = "EX" Then
        Dim u As Outlook.ExchangeUser
        Set u = m.Sender.GetExchangeUser
        If Not u Is Nothing Then a = u.PrimarySmtpAddress
    End If
    If a = "" Then a = m.SenderEmailAddress
    RemitenteSMTP = a
End Function

' Hora de recepcion en UTC (ISO 8601) respetando horario de verano de esa fecha.
Private Function IsoUtc(ByVal fecha As Date) As String
    Dim utc As Date
    On Error GoTo Respaldo
    utc = Application.Session.GetDefaultFolder(olFolderInbox).PropertyAccessor.LocalTimeToUTC(fecha)
    IsoUtc = Format$(utc, "yyyy-mm-dd") & "T" & Format$(utc, "hh:nn:ss") & "Z"
    Exit Function
Respaldo:
    On Error Resume Next
    Dim it As Object, minutos As Long
    For Each it In GetObject("winmgmts:\\.\root\cimv2").ExecQuery("Select CurrentTimeZone From Win32_ComputerSystem")
        minutos = it.CurrentTimeZone
    Next
    utc = DateAdd("n", -minutos, fecha)
    IsoUtc = Format$(utc, "yyyy-mm-dd") & "T" & Format$(utc, "hh:nn:ss") & "Z"
End Function

' "nombre":"valor" con el valor escapado para JSON (todo en ASCII: acentos y
' simbolos van como \uXXXX para que no se pierdan al viajar).
Private Function JPar(ByVal nombre As String, ByVal valor As String) As String
    JPar = """" & nombre & """:""" & JEsc(valor) & """"
End Function

Private Function JEsc(ByVal s As String) As String
    Dim n As Long, i As Long, c As Long, partes() As String
    n = Len(s)
    If n = 0 Then Exit Function
    ReDim partes(1 To n)
    For i = 1 To n
        c = AscW(Mid$(s, i, 1))
        If c < 0 Then c = c + 65536
        Select Case c
            Case 34: partes(i) = "\"""
            Case 92: partes(i) = "\\"
            Case 10: partes(i) = "\n"
            Case 13: partes(i) = "\r"
            Case 9: partes(i) = "\t"
            Case 32 To 126: partes(i) = ChrW(c)
            Case Else: partes(i) = "\u" & Right$("000" & Hex$(c), 4)
        End Select
    Next i
    JEsc = Join(partes, "")
End Function

' Valor de texto "clave":"valor" de la respuesta (JSON simple).
Private Function JVal(ByVal json As String, ByVal clave As String) As String
    Dim p As Long, ini As Long, fin As Long
    p = InStr(1, json, """" & clave & """:""")
    If p = 0 Then Exit Function
    ini = p + Len(clave) + 4
    fin = InStr(ini, json, """")
    If fin > ini Then JVal = Mid$(json, ini, fin - ini)
End Function

Private Sub Registrar(ByVal texto As String)
    On Error Resume Next
    Dim f As Integer
    f = FreeFile
    Open Environ$("APPDATA") & "\OrdenesLW.log" For Append As #f
    Print #f, Format$(Now, "yyyy-mm-dd hh:nn:ss") & " | " & texto
    Close #f
End Sub
