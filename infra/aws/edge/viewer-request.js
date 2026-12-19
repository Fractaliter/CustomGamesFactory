function handler(event) {
  var request = event.request;
  var host = request.headers.host && request.headers.host.value;
  if (host === "www.customgamesfactory.com") {
    var location = "https://customgamesfactory.com" + request.uri;
    var query = request.querystring;
    var parts = [];
    for (var key in query) {
      if (!Object.prototype.hasOwnProperty.call(query, key)) continue;
      var item = query[key];
      if (item.multiValue) {
        for (var i = 0; i < item.multiValue.length; i++) {
          parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(item.multiValue[i].value));
        }
      } else if (item.value === "") {
        parts.push(encodeURIComponent(key));
      } else {
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(item.value));
      }
    }
    if (parts.length) location += "?" + parts.join("&");
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: location } }
    };
  }

  var uri = request.uri;
  if (uri === "/download/klient.json" || uri === "/pobierz/klient.json") {
    var manifestLocation = "https://customgamesfactory.com/download/client.json";
    var manifestQuery = request.querystring;
    var manifestParts = [];
    for (var manifestKey in manifestQuery) {
      if (!Object.prototype.hasOwnProperty.call(manifestQuery, manifestKey)) continue;
      var manifestItem = manifestQuery[manifestKey];
      if (manifestItem.multiValue) {
        for (var manifestIndex = 0; manifestIndex < manifestItem.multiValue.length; manifestIndex++) {
          manifestParts.push(encodeURIComponent(manifestKey) + "=" + encodeURIComponent(manifestItem.multiValue[manifestIndex].value));
        }
      } else if (manifestItem.value === "") {
        manifestParts.push(encodeURIComponent(manifestKey));
      } else {
        manifestParts.push(encodeURIComponent(manifestKey) + "=" + encodeURIComponent(manifestItem.value));
      }
    }
    if (manifestParts.length) manifestLocation += "?" + manifestParts.join("&");
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: manifestLocation } }
    };
  }
  if (uri === "/pobierz" || uri.indexOf("/pobierz/") === 0) {
    var downloadPath = uri === "/pobierz" ? "/download/" : "/download/" + uri.substring("/pobierz/".length);
    if (downloadPath === "/download/klient.json") downloadPath = "/download/client.json";
    var downloadLocation = "https://customgamesfactory.com" + downloadPath;
    var downloadQuery = request.querystring;
    var downloadParts = [];
    for (var downloadKey in downloadQuery) {
      if (!Object.prototype.hasOwnProperty.call(downloadQuery, downloadKey)) continue;
      var downloadItem = downloadQuery[downloadKey];
      if (downloadItem.multiValue) {
        for (var downloadIndex = 0; downloadIndex < downloadItem.multiValue.length; downloadIndex++) {
          downloadParts.push(encodeURIComponent(downloadKey) + "=" + encodeURIComponent(downloadItem.multiValue[downloadIndex].value));
        }
      } else if (downloadItem.value === "") {
        downloadParts.push(encodeURIComponent(downloadKey));
      } else {
        downloadParts.push(encodeURIComponent(downloadKey) + "=" + encodeURIComponent(downloadItem.value));
      }
    }
    if (downloadParts.length) downloadLocation += "?" + downloadParts.join("&");
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: downloadLocation } }
    };
  }
  if (uri === "/api" || uri.indexOf("/api/") === 0) {
    return request;
  }
  if (uri.endsWith("/")) {
    request.uri = uri + "index.html";
  } else if (uri.indexOf(".") === -1) {
    request.uri = "/index.html";
  }
  return request;
}
