@setlocal
@rem Never a node that lies in the current folder: cmd would look there first.
@set "NoDefaultCurrentDirectoryInExePath=1"
@node.exe "%~dp0distudio.mjs" %*
