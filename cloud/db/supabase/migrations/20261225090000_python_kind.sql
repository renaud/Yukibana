-- A project kind for Python: a folder of .py files, run by the Python the IDE installs, with its packages (if any)
-- listed in `requirements.txt`. Adding a value to an enum is the only change: no row changes.

set local lock_timeout = '10s';
set local statement_timeout = '5min';

alter type app.project_kind add value 'python' after 'scala-sbt';
