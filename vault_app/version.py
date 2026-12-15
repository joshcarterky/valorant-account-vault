"""Single source of truth for the app version.

build.bat reads this and passes it to Inno Setup, and the updater compares
it with the latest GitHub release tag. Bump it before every release.
"""

__version__ = "1.3.1"
