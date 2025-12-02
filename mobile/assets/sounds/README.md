# Medication Reminder Sound Files

This directory contains sound files for medication reminder notifications.

## Required Sound Files

The following sound files are used by the medication reminder system:

- `default_alarm.mp3` - Default alarm sound for medication reminders
- `gentle_alarm.mp3` - Gentle alarm sound (for users who prefer softer notifications)
- `urgent_alarm.mp3` - Urgent alarm sound (for users who prefer more attention-grabbing notifications)
- `notification.mp3` - Fallback notification sound (used if specific alarm files are not found)

## Adding Sound Files

1. Place your sound files in this directory (`mobile/assets/sounds/`)
2. Supported formats: MP3, WAV, OGG
3. Recommended duration: 2-5 seconds for alarm sounds
4. Recommended format: MP3 at 44.1kHz sample rate

## Sound Preference Mapping

- `default` → `default_alarm.mp3`
- `gentle` → `gentle_alarm.mp3`
- `urgent` → `urgent_alarm.mp3`

If a specific sound file is not found, the system will fall back to `notification.mp3`, and if that's also missing, it will use the system notification sound.

## Notes

- The app will work without these files (using system sounds as fallback)
- Sound files should be optimized for mobile devices (reasonable file size)
- Test sounds on both Android and iOS devices to ensure compatibility


