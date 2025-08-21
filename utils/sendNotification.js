// utils/sendNotification.js
const admin = require("firebase-admin");
const serviceAccount = require("../serviceaccountkey.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});
/**
 * Send a high-priority call notification
 * @param {string} token - Receiver FCM token
 * @param {Object} data - Call data (callId, callerName, etc)
 * @param {string} type - Call type (audio/video)
 */
async function sendCallNotification(token, data, type) {
  if (!token) {
    console.log("⚠️ No FCM token provided for call notification.");
    return;
  }

  await admin.messaging().send({
    token,
    android: {
      priority: "high",
      notification: {
        channelId: "call_channel",
        title: `Incoming ${type} call`,
        body: `${data.callerName} is calling you`,
        sound: "default",
        clickAction: "FLUTTER_NOTIFICATION_CLICK"
      }
    },
    apns: {
      payload: {
        aps: {
          sound: "default",
          category: "CALL_INCOMING",
        }
      }
    },
    data: {
      ...data,
      type: "incoming_call"
    }
  });
  console.log(`✅ Call notification sent to FCM token: ${token}`);
}

/**
 * Send a regular message notification
 * @param {string} token - Receiver FCM token
 * @param {Object} message - Message data
 */
async function sendMessageNotification(token, message) {
  if (!token) {
    console.log("⚠️ No FCM token provided for message notification.");
    return;
  }

  await admin.messaging().send({
    token,
    android: {
      priority: "high",
      notification: {
        title: message.senderName || "New Message",
        body: message.type === "text" ? message.content : `Sent a ${message.type}`,
        sound: "default",
      }
    },
    apns: {
      payload: {
        aps: {
          sound: "default",
        }
      }
    },
    data: {
      ...message,
      type: "message"
    }
  });
  console.log(`✅ Message notification sent to FCM token: ${token}`);
}

module.exports = {
  sendCallNotification,
  sendMessageNotification
};
