chrome.action.onClicked.addListener((tab) => {
  chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (streamId) => {
    if (chrome.runtime.lastError) {
      console.error(chrome.runtime.lastError.message);
      return;
    }
    const url = chrome.runtime.getURL(`deck.html?streamId=${encodeURIComponent(streamId)}`);
    chrome.tabs.create({ url });
  });
});