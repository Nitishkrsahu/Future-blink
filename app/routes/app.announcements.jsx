import { useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { connectDB } from "../mongodb.server";
import Announcement from "../models/Announcement";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  
  let announcement = "";
  let mongoError = null;

  try {
    await connectDB();
    const result = await Announcement.findOne({
      shop: session.shop,
    });
    announcement = result?.announcement || "";
  } catch (error) {
    console.error("MongoDB connection error in loader:", error.message);
    mongoError = error.message;
  }

  return {
    announcement,
    mongoError,
  };
};

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  if (request.method !== "POST") {
    return { error: "Invalid method" };
  }

  const formData = await request.formData();
  const announcementText = formData.get("announcement");

  if (!announcementText) {
    return { error: "Announcement text is required" };
  }

  try {
    // Save to MongoDB with error handling
    let mongoSuccess = false;
    try {
      await connectDB();
      await Announcement.findOneAndUpdate(
        { shop: session.shop },
        { announcement: announcementText },
        { upsert: true }
      );
      console.log("✅ MongoDB save successful");
      mongoSuccess = true;
    } catch (mongoErr) {
      console.error("⚠️ MongoDB save failed:", mongoErr.message);
      // Continue even if MongoDB fails - Shopify metafield is backup
    }

    // Get shop ID first
    const shopQuery = await admin.graphql(`#graphql
      query {
        shop {
          id
        }
      }
    `);
    
    const shopData = await shopQuery.json();
    const shopId = shopData.data?.shop?.id;

    // Save to Shopify Shop Metafield
    const metafieldResponse = await admin.graphql(
      `#graphql
      mutation SetShopMetafield($ownerId: ID!, $namespace: String!, $key: String!, $value: String!, $type: String!) {
        metafieldsSet(metafields: [{
          ownerId: $ownerId
          namespace: $namespace
          key: $key
          value: $value
          type: $type
        }]) {
          metafields {
            id
            key
            value
          }
          userErrors {
            field
            message
          }
        }
      }`,
      {
        variables: {
          ownerId: shopId,
          namespace: "futureblink",
          key: "announcement_text",
          value: announcementText,
          type: "single_line_text_field",
        },
      }
    );

    const metafieldResult = await metafieldResponse.json();

    if (metafieldResult.data?.metafieldsSet?.userErrors?.length > 0) {
      console.error("❌ Metafield error:", metafieldResult.data.metafieldsSet.userErrors);
      return {
        success: false,
        error: metafieldResult.data.metafieldsSet.userErrors[0].message,
      };
    }

    console.log("Shopify metafield saved successfully");
    return {
      success: true,
      message: `Announcement saved successfully! ${!mongoSuccess ? "(MongoDB unavailable - using Shopify metafield as backup)" : ""}`,
      announcement: announcementText,
    };
  } catch (error) {
    console.error("Error saving announcement:", error);
    return { error: "Failed to save announcement: " + error.message };
  }
};

export default function AnnouncementsPage() {
  const { announcement, mongoError } = useLoaderData();
  const fetcher = useFetcher();
  const [announcementText, setAnnouncementText] = useState(announcement);

  return (
    <div style={{ padding: "20px", maxWidth: "600px" }}>
      <h1>Announcements</h1>
      
      {mongoError && (
        <div style={{ padding: "12px", backgroundColor: "#fff3cd", color: "#856404", borderRadius: "4px", marginBottom: "16px" }}>
          MongoDB Connection Warning: {mongoError}
          <br />
          <small>Using Shopify Metafield as backup. Data will still be saved!</small>
        </div>
      )}

      {fetcher.data?.success && (
        <div style={{ padding: "12px", backgroundColor: "#d4edda", color: "#155724", borderRadius: "4px", marginBottom: "16px" }}>
          ✓ {fetcher.data.message}
        </div>
      )}

      {fetcher.data?.error && (
        <div style={{ padding: "12px", backgroundColor: "#f8d7da", color: "#721c24", borderRadius: "4px", marginBottom: "16px" }}>
          ✗ {fetcher.data.error}
        </div>
      )}

      <fetcher.Form method="POST" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <label style={{ display: "block", marginBottom: "8px", fontWeight: "500" }}>
            Announcement Text
          </label>
          <textarea
            name="announcement"
            value={announcementText}
            onChange={(e) => setAnnouncementText(e.target.value)}
            placeholder="Enter your announcement message"
            style={{
              width: "100%",
              padding: "10px",
              border: "1px solid #ddd",
              borderRadius: "4px",
              fontFamily: "inherit",
              fontSize: "14px",
              minHeight: "100px",
              boxSizing: "border-box",
            }}
          />
        </div>

        <button
          type="submit"
          disabled={fetcher.state === "submitting"}
          style={{
            padding: "10px 20px",
            backgroundColor: "#007bff",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: fetcher.state === "submitting" ? "not-allowed" : "pointer",
            opacity: fetcher.state === "submitting" ? 0.6 : 1,
            fontSize: "14px",
            fontWeight: "500",
          }}
        >
          {fetcher.state === "submitting" ? "Saving..." : "Save Announcement"}
        </button>
      </fetcher.Form>
    </div>
  );
}
