import { useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { connectDB } from "../mongodb.server";
import Announcement from "../models/Announcement";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  await connectDB();

  const announcement = await Announcement.findOne({
    shop: session.shop,
  });

  return {
    announcement: announcement?.announcement || "",
  };
};

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  await connectDB();

  if (request.method !== "POST") {
    return { error: "Invalid method" };
  }

  const formData = await request.formData();
  const announcementText = formData.get("announcement");

  if (!announcementText) {
    return { error: "Announcement text is required" };
  }

  try {
    // Save to MongoDB
    await Announcement.findOneAndUpdate(
      { shop: session.shop },
      { announcement: announcementText },
      { upsert: true }
    );

    // Save to Shopify Shop Metafield
    const metafieldResponse = await admin.graphql(
      `#graphql
      mutation SetShopMetafield($metafields: [MetafieldInput!]!) {
        metafieldsSet(metafields: $metafields) {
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
          metafields: [
            {
              namespace: "futureblink",
              key: "announcement_text",
              value: announcementText,
              type: "single_line_text_field",
            },
          ],
        },
      }
    );

    const metafieldResult = await metafieldResponse.json();

    if (metafieldResult.data?.metafieldsSet?.userErrors?.length > 0) {
      return {
        success: false,
        error: metafieldResult.data.metafieldsSet.userErrors[0].message,
      };
    }

    return {
      success: true,
      message: "Announcement saved successfully!",
      announcement: announcementText,
    };
  } catch (error) {
    console.error("Error saving announcement:", error);
    return { error: "Failed to save announcement" };
  }
};

export default function AnnouncementsPage() {
  const { announcement } = useLoaderData();
  const fetcher = useFetcher();
  const [announcementText, setAnnouncementText] = useState(announcement);
  const isLoading = fetcher.state === "submitting";

  const successMessage = fetcher.data?.success
    ? fetcher.data.message
    : null;
  const errorMessage = fetcher.data?.error || null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append("announcement", announcementText);
    fetcher.submit(formData, { method: "POST" });
  };

  return (
    <div style={{ padding: "20px" }}>
      <h1>Announcements</h1>
      
      {successMessage && (
        <div
          style={{
            marginBottom: "16px",
            padding: "12px",
            backgroundColor: "#d4edda",
            color: "#155724",
            borderRadius: "4px",
            border: "1px solid #c3e6cb",
          }}
        >
          ✓ {successMessage}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            marginBottom: "16px",
            padding: "12px",
            backgroundColor: "#f8d7da",
            color: "#721c24",
            borderRadius: "4px",
            border: "1px solid #f5c6cb",
          }}
        >
          ✗ {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: "16px" }}>
          <label htmlFor="announcement" style={{ display: "block", marginBottom: "8px", fontWeight: "500" }}>
            Announcement Text
          </label>
          <textarea
            id="announcement"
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
          disabled={isLoading}
          style={{
            padding: "10px 20px",
            backgroundColor: "#007bff",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: isLoading ? "not-allowed" : "pointer",
            opacity: isLoading ? 0.6 : 1,
            fontSize: "14px",
            fontWeight: "500",
          }}
        >
          {isLoading ? "Saving..." : "Save Announcement"}
        </button>
      </form>
    </div>
  );
}
