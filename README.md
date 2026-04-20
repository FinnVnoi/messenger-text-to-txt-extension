# Messenger Text to TXT

A lightweight Chrome extension that catches very long pasted text in Messenger and helps turn it into a `.txt` attachment instead.

It is useful when you want to send logs, notes, code, or long blocks of text without flooding the chat box.

## Features

- Detects long pasted text in Messenger and Facebook Messages
- Lets you choose between:
  - converting to `.txt`
  - keeping the original text
  - cancelling the action
- Optional auto-convert mode for future pastes
- Configurable character threshold
- Vietnamese and English UI
- Small popup settings panel
- Clean in-page modal UI

## Supported pages

- `https://www.messenger.com/*`
- `https://messenger.com/*`
- `https://www.facebook.com/messages/*`
- `https://facebook.com/messages/*`

## How it works

When pasted content exceeds the configured threshold, the extension intercepts the paste event.

Depending on your settings, it will either:

- ask whether to convert the text into a `.txt` file, or
- automatically create a `.txt` attachment

The generated file name can be based on the current chat name and timestamp.

## Installation

### Load unpacked in Chrome

1. Download or clone this repository.
2. Open `chrome://extensions/`
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the project folder.

## Settings

The popup allows you to configure:

- **Enable extension**: turn interception on or off
- **Character threshold**: minimum pasted length before trigger
- **Mode**:
  - **Ask before converting**
  - **Convert automatically**
- **Language**: Vietnamese or English

## Project structure

```text
.
├── manifest.json
├── content.js
├── content.css
├── popup.html
├── popup.js
└── README.md
```

## Notes

- The extension uses `chrome.storage.sync` to keep settings.
- It is currently packaged as a Manifest V3 extension.
- Behavior may depend on Messenger UI changes, since Messenger's DOM can shift over time.

## License

MIT
